"""Regression tests for Gemini model normalization, logging, validation, and non-retryable errors."""

from __future__ import annotations

import logging
import sys
import types
from types import SimpleNamespace


import pytest
from rest_framework import serializers as drf_serializers
from rest_framework.test import APIRequestFactory


from apps.accounts.models import User
from apps.integrations.services import normalize_gemini_model, test_gemini_connection as check_gemini_connection
from apps.workflows.serializers import WorkflowSerializer
from apps.workspaces.models import Workspace, WorkspaceMembership
from engine.executor import execute_workflow_graph
from engine.graph import GEMINI_NODE_TYPES, validate_graph
from engine.nodes import ai as ai_nodes


def _create_user_ws(email: str = "gemini-test@example.local"):
    user = User.objects.create_user(
        email=email,
        password="StrongPassword123!",
        is_staff=True,
    )
    ws = Workspace.objects.create(name=f"{email} WS", owner=user)
    WorkspaceMembership.objects.create(workspace=ws, user=user, role="owner")
    return user, ws


def _install_fake_genai(monkeypatch, generate_fn, *, get_fn=None):
    calls: list[dict] = []

    class FakeModels:
        def generate_content(self, *, model, contents, config=None):
            calls.append({"model": model, "contents": contents, "config": config})
            return generate_fn(model=model, contents=contents, config=config)

        def get(self, *, model):
            calls.append({"get_model": model})
            if get_fn is not None:
                return get_fn(model=model)
            return SimpleNamespace(name=f"models/{model}")

    class FakeClient:
        def __init__(self, api_key):
            self.api_key = api_key
            self.models = FakeModels()

    class FakeGenerateContentConfig:
        def __init__(self, **kwargs):
            self.kwargs = kwargs

    google_mod = types.ModuleType("google")
    genai_mod = types.ModuleType("google.genai")
    types_mod = types.ModuleType("google.genai.types")
    genai_mod.Client = FakeClient
    genai_mod.types = types_mod
    types_mod.GenerateContentConfig = FakeGenerateContentConfig
    google_mod.genai = genai_mod

    monkeypatch.setitem(sys.modules, "google", google_mod)
    monkeypatch.setitem(sys.modules, "google.genai", genai_mod)
    monkeypatch.setitem(sys.modules, "google.genai.types", types_mod)
    return calls


@pytest.mark.parametrize("raw", [None, "", "   ", '""', "''"])
def test_normalize_gemini_model_falls_back_to_default(settings, raw):
    settings.GEMINI_DEFAULT_MODEL = "gemini-3.5-flash-lite"
    assert normalize_gemini_model(raw) == "gemini-3.5-flash-lite"


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("  gemini-3.5-flash-lite  ", "gemini-3.5-flash-lite"),
        ('"gemini-3.5-flash-lite"', "gemini-3.5-flash-lite"),
        ("'gemini-3.5-flash-lite'", "gemini-3.5-flash-lite"),
        (" '\" gemini-3.5-flash-lite \"' ", "gemini-3.5-flash-lite"),
        ("models/gemini-3.5-flash-lite", "gemini-3.5-flash-lite"),
        ("models/models/gemini-3.5-flash-lite", "gemini-3.5-flash-lite"),
        ("MODELS/models/  gemini-3.5-flash-lite ", "gemini-3.5-flash-lite"),
        ('"models/models/gemini-3.5-flash-lite"', "gemini-3.5-flash-lite"),
    ],
)
def test_normalize_gemini_model_cleans_valid_formats(settings, raw, expected):
    settings.GEMINI_DEFAULT_MODEL = "gemini-3.5-flash-lite"
    assert normalize_gemini_model(raw) == expected


@pytest.mark.parametrize(
    "raw",
    [
        {"name": "gemini-3.5-flash-lite"},
        ["gemini-3.5-flash-lite"],
        123,
        True,
        "{{input.model}}",
        "models/{{nodes.n1.output.model}}",
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
        "http://example.com/model",
        "generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite",
        "gemini-3.5-flash-lite:generateContent",
        "gemini-3.5-flash-lite?key=secret",
        "gemini-3.5-flash-lite#frag",
        "bad/model/name",
        "gemini 3.5 flash",
        "models/",
        "models/models/",
    ],
)
def test_normalize_gemini_model_rejects_invalid_values(settings, raw):
    settings.GEMINI_DEFAULT_MODEL = "gemini-3.5-flash-lite"
    with pytest.raises(ValueError):
        normalize_gemini_model(raw)


@pytest.mark.django_db
def test_all_seven_gemini_nodes_pass_normalized_model_and_log_repr_without_secret(settings, monkeypatch, caplog):
    secret_key = "SUPER-SECRET-GEMINI-KEY-DO-NOT-LOG"
    settings.GEMINI_API_KEY = secret_key
    settings.GEMINI_DEFAULT_MODEL = "gemini-3.5-flash-lite"

    calls = _install_fake_genai(
        monkeypatch,
        lambda **kwargs: SimpleNamespace(text='{"label":"ok","reason":"test","sentiment":"neutral"}'),
    )

    node_configs = {
        "gemini_ai": {"model": '"models/models/gemini-3.5-flash-lite"', "prompt": "Hello"},
        "text_summarizer": {"model": "  ", "text": "Long text", "style": "bullets"},
        "text_classifier": {"model": "models/gemini-3.5-flash-lite", "text": "Help", "categories": "ok,bad"},
        "text_generator": {"model": "", "instructions": "Write a note", "tone": "professional"},
        "information_extractor": {"model": None, "text": "Ada <ada@example.local>", "fields": "name,email"},
        "sentiment_analysis": {"text": "Great product"},
        "structured_json": {"model": "'gemini-3.5-flash-lite'", "prompt": "Return json", "schema": "{}"},
    }
    assert set(node_configs.keys()) == GEMINI_NODE_TYPES

    handlers = {
        "gemini_ai": ai_nodes._gemini_ai,
        "text_summarizer": ai_nodes._text_summarizer,
        "text_classifier": ai_nodes._text_classifier,
        "text_generator": ai_nodes._text_generator,
        "information_extractor": ai_nodes._information_extractor,
        "sentiment_analysis": ai_nodes._sentiment_analysis,
        "structured_json": ai_nodes._structured_json,
    }

    user, ws = _create_user_ws()
    caplog.set_level(logging.INFO, logger=ai_nodes.logger.name)

    for node_type, cfg in node_configs.items():
        res = handlers[node_type](
            cfg,
            {"input": {}, "nodes": {}},
            {"workspace_id": str(ws.id), "node_id": f"node_{node_type}", "actor_user": user},
        )
        assert res["model"] == "gemini-3.5-flash-lite"

    assert len(calls) == 7
    assert all(call["model"] == "gemini-3.5-flash-lite" for call in calls)
    assert "'gemini-3.5-flash-lite'" in caplog.text
    assert secret_key not in caplog.text


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("code", "message"),
    [
        (400, "400 INVALID_ARGUMENT: GenerateContentRequest.model: unexpected model name format"),
        (401, "401 UNAUTHENTICATED: API key invalid"),
        (403, "403 PERMISSION_DENIED: access denied"),
        (404, "404 NOT_FOUND: model not found"),
    ],
)
def test_executor_does_not_retry_non_retryable_gemini_errors(settings, monkeypatch, code, message):
    settings.GEMINI_API_KEY = "env-test-key"
    settings.GEMINI_DEFAULT_MODEL = "gemini-3.5-flash-lite"
    user, ws = _create_user_ws(f"noretry-{code}@example.local")

    class FakeApiError(Exception):
        def __init__(self, msg, status_code):
            super().__init__(msg)
            self.code = status_code

    def failing_generate(**kwargs):
        raise FakeApiError(message, code)

    calls = _install_fake_genai(monkeypatch, failing_generate)

    nodes = [
        {"id": "t1", "data": {"nodeType": "manual_trigger", "label": "Start", "config": {}}},
        {
            "id": "ai1",
            "data": {
                "nodeType": "gemini_ai",
                "label": "Gemini AI",
                "config": {"prompt": "Say hello"},
            },
        },
    ]
    edges = [{"id": "e1", "source": "t1", "target": "ai1"}]

    result = execute_workflow_graph(
        workflow_id="wf-noretry",
        workspace_id=str(ws.id),
        execution_id="exec-noretry",
        nodes=nodes,
        edges=edges,
        trigger_input={},
        actor_user=user,
        max_retries=2,
    )

    assert result["status"] == "failed"
    assert len(calls) == 1
    ai_rec = next(r for r in result["node_results"] if r["node_id"] == "ai1")
    assert ai_rec["retry_count"] == 0


@pytest.mark.django_db
def test_workflow_serializer_and_graph_validate_gemini_model(settings):
    settings.GEMINI_API_KEY = "env-test-key"
    settings.GEMINI_DEFAULT_MODEL = "gemini-3.5-flash-lite"
    user, ws = _create_user_ws("serializer-model@example.local")

    request = APIRequestFactory().post("/api/v1/workflows/")
    request.user = user
    serializer = WorkflowSerializer(context={"request": request})

    # Empty and prefixed valid models are accepted and normalized
    valid_nodes = [
        {"id": "t1", "data": {"nodeType": "manual_trigger", "label": "Start", "config": {}}},
        {
            "id": "ai1",
            "data": {
                "nodeType": "gemini_ai",
                "label": "Gemini AI",
                "config": {"model": '"models/models/gemini-3.5-flash-lite"', "prompt": "Hi"},
            },
        },
        {
            "id": "ai2",
            "data": {
                "nodeType": "text_summarizer",
                "label": "Summarize",
                "config": {"model": "", "text": "Hello"},
            },
        },
    ]
    cleaned = serializer.validate_nodes(valid_nodes)
    assert cleaned[1]["data"]["config"]["model"] == "gemini-3.5-flash-lite"
    assert cleaned[2]["data"]["config"]["model"] == ""

    graph_ok = validate_graph(
        cleaned,
        [{"id": "e1", "source": "t1", "target": "ai1"}, {"id": "e2", "source": "ai1", "target": "ai2"}],
        workspace_id=str(ws.id),
        user=user,
    )
    assert graph_ok.valid is True

    # Invalid URL / template / non-string models are rejected consistently
    bad_nodes = [
        {"id": "t1", "data": {"nodeType": "manual_trigger", "label": "Start", "config": {}}},
        {
            "id": "ai1",
            "data": {
                "nodeType": "gemini_ai",
                "label": "Gemini AI",
                "config": {
                    "model": "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
                    "prompt": "Hi",
                },
            },
        },
    ]
    with pytest.raises(drf_serializers.ValidationError):
        serializer.validate_nodes(bad_nodes)

    graph_bad = validate_graph(
        bad_nodes,
        [{"id": "e1", "source": "t1", "target": "ai1"}],
        workspace_id=str(ws.id),
        user=user,
    )
    assert graph_bad.valid is False
    assert any("model" in err.lower() for err in graph_bad.errors)


def test_test_gemini_connection_normalizes_and_rejects_invalid_model(settings, monkeypatch, caplog):
    secret_key = "CONNECTION-SECRET-DO-NOT-LOG"
    settings.GEMINI_DEFAULT_MODEL = "gemini-3.5-flash-lite"
    calls = _install_fake_genai(monkeypatch, lambda **kwargs: SimpleNamespace(text="ok"))

    caplog.set_level(logging.INFO, logger="apps.integrations.services")

    invalid = check_gemini_connection(secret_key, {"model": "bad"})
    assert invalid["ok"] is False
    assert invalid["status"] == "invalid_model"
    assert len(calls) == 0

    valid = check_gemini_connection(secret_key, '"models/models/gemini-3.5-flash-lite"')
    assert valid["ok"] is True
    assert valid["status"] == "valid"
    assert calls == [{"get_model": "gemini-3.5-flash-lite"}]
    assert "'gemini-3.5-flash-lite'" in caplog.text
    assert secret_key not in caplog.text
