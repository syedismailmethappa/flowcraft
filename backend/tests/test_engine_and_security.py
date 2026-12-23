import pytest
from apps.common.security import decrypt_payload, encrypt_payload, redact_secrets, validate_outbound_url
from engine.executor import execute_workflow_graph
from engine.expressions import ExpressionError, render_value
from engine.graph import validate_graph


def test_graph_cycle_detection():
    nodes = [
        {"id": "t1", "data": {"nodeType": "manual_trigger", "label": "Start"}},
        {"id": "a", "data": {"nodeType": "set_fields", "label": "A"}},
        {"id": "b", "data": {"nodeType": "log_output", "label": "B"}},
    ]
    edges = [
        {"id": "e1", "source": "t1", "target": "a"},
        {"id": "e2", "source": "a", "target": "b"},
        {"id": "e3", "source": "b", "target": "a"},
    ]
    result = validate_graph(nodes, edges)
    assert not result.valid
    assert any("Cycle" in err for err in result.errors)


def test_restricted_expression_parser():
    ctx = {"input": {"email": "ada@example.local"}, "nodes": {"n1": {"output": {"text": "hello"}}}}
    assert render_value("Hi {{input.email}}", ctx) == "Hi ada@example.local"
    assert render_value("{{nodes.n1.output.text}}", ctx) == "hello"
    with pytest.raises(ExpressionError):
        render_value("{{__class__.__mro__}}", ctx)


def test_encryption_and_redaction():
    secret = {"api_key": "super-secret-value-123"}
    token = encrypt_payload(secret)
    assert "super-secret" not in token
    assert decrypt_payload(token) == secret
    redacted = redact_secrets({"api_key": "abc", "nested": {"password": "xyz", "ok": 1}})
    assert redacted["api_key"] == "[REDACTED]"
    assert redacted["nested"]["password"] == "[REDACTED]"
    assert redacted["nested"]["ok"] == 1


@pytest.mark.parametrize(
    "bad_url",
    [
        "file:///etc/passwd",
        "http://169.254.169.254/latest/meta-data/",
        "http://127.0.0.1:8000/api/health/",
        "http://localhost:8000/",
    ],
)
def test_ssrf_protection_blocks_unsafe_targets(bad_url):
    with pytest.raises(ValueError):
        validate_outbound_url(bad_url)


def test_conditional_branch_execution():
    nodes = [
        {"id": "t1", "data": {"nodeType": "manual_trigger", "label": "Start", "config": {}}},
        {"id": "c1", "data": {"nodeType": "if_else", "label": "Check", "config": {"left": "{{input.priority}}", "operator": "equals", "right": "high"}}},
        {"id": "l_true", "data": {"nodeType": "log_output", "label": "True Branch", "config": {"label": "branch", "message": "HIGH"}}},
        {"id": "l_false", "data": {"nodeType": "log_output", "label": "False Branch", "config": {"label": "branch", "message": "LOW"}}},
    ]
    edges = [
        {"id": "e1", "source": "t1", "target": "c1"},
        {"id": "e2", "source": "c1", "sourceHandle": "true", "target": "l_true"},
        {"id": "e3", "source": "c1", "sourceHandle": "false", "target": "l_false"},
    ]
    res = execute_workflow_graph(
        workflow_id="wf-1",
        workspace_id="ws-1",
        execution_id="ex-1",
        nodes=nodes,
        edges=edges,
        trigger_input={"priority": "high"},
    )
    assert res["status"] == "completed"
    statuses = {r["node_id"]: r["status"] for r in res["node_results"]}
    assert statuses["l_true"] == "completed"
    assert statuses["l_false"] == "skipped"
