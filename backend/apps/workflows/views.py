from django.db import transaction
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.common.workspace import get_user_workspace
from apps.executions.serializers import WorkflowExecutionSerializer
from apps.executions.services import run_workflow_execution
from apps.workflows.models import Workflow, WorkflowEdge, WorkflowNode, WorkflowVersion
from apps.workflows.serializers import WorkflowSerializer
from apps.workspaces.models import ActivityLog
from engine.graph import validate_graph
from engine.registry import ensure_registry_loaded, get_registered_node


def _sync_graph_tables(workflow: Workflow) -> None:
    nodes = workflow.graph_nodes or []
    edges = workflow.graph_edges or []
    workflow.nodes.all().delete()
    workflow.edges.all().delete()
    WorkflowNode.objects.bulk_create(
        [
            WorkflowNode(
                workflow=workflow,
                node_key=str(n.get("id", "")),
                node_type=str((n.get("data") or {}).get("nodeType", "")),
                label=str((n.get("data") or {}).get("label", "")),
                position_x=float((n.get("position") or {}).get("x", 0)),
                position_y=float((n.get("position") or {}).get("y", 0)),
                config=(n.get("data") or {}).get("config") or {},
            )
            for n in nodes
            if n.get("id")
        ]
    )
    WorkflowEdge.objects.bulk_create(
        [
            WorkflowEdge(
                workflow=workflow,
                edge_key=str(e.get("id", "")),
                source_key=str(e.get("source", "")),
                target_key=str(e.get("target", "")),
                source_handle=e.get("sourceHandle"),
                target_handle=e.get("targetHandle"),
            )
            for e in edges
            if e.get("id")
        ]
    )


class WorkflowViewSet(viewsets.ModelViewSet):
    serializer_class = WorkflowSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        ws = get_user_workspace(self.request.user)
        qs = Workflow.objects.filter(workspace=ws)
        status_param = self.request.query_params.get("status")
        if status_param in {"active", "inactive", "archived"}:
            qs = qs.filter(status=status_param)
        search = self.request.query_params.get("search")
        if search:
            qs = qs.filter(name__icontains=search)
        return qs

    @transaction.atomic
    def perform_create(self, serializer):
        ws = get_user_workspace(self.request.user)
        wf = serializer.save(workspace=ws, current_version=1)
        WorkflowVersion.objects.create(
            workflow=wf, version_number=1, nodes=wf.graph_nodes, edges=wf.graph_edges
        )
        _sync_graph_tables(wf)
        ActivityLog.objects.create(
            workspace=ws,
            actor_email=self.request.user.email,
            action="workflow.created",
            target_type="workflow",
            target_name=wf.name,
        )

    @transaction.atomic
    def perform_update(self, serializer):
        instance = self.get_object()
        next_version = instance.current_version + 1
        wf = serializer.save(current_version=next_version)
        WorkflowVersion.objects.create(
            workflow=wf, version_number=next_version, nodes=wf.graph_nodes, edges=wf.graph_edges
        )
        _sync_graph_tables(wf)
        ActivityLog.objects.create(
            workspace=wf.workspace,
            actor_email=self.request.user.email,
            action="workflow.updated",
            target_type="workflow",
            target_name=wf.name,
        )

    @action(detail=True, methods=["post"])
    def duplicate(self, request, pk=None):
        src = self.get_object()
        clone = Workflow.objects.create(
            workspace=src.workspace,
            name=f"{src.name} (Copy)",
            description=src.description,
            status="inactive",
            tags=list(src.tags or []),
            current_version=1,
            graph_nodes=list(src.graph_nodes or []),
            graph_edges=list(src.graph_edges or []),
        )
        WorkflowVersion.objects.create(
            workflow=clone, version_number=1, nodes=clone.graph_nodes, edges=clone.graph_edges
        )
        _sync_graph_tables(clone)
        return Response(WorkflowSerializer(clone).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def validate(self, request, pk=None):
        wf = self.get_object()
        result = validate_graph(
            wf.graph_nodes or [],
            wf.graph_edges or [],
            workspace_id=str(wf.workspace_id),
            user=request.user,
        )
        return Response(
            {
                "valid": result.valid,
                "errors": result.errors,
                "execution_order": result.execution_order,
            }
        )

    @action(detail=True, methods=["post"])
    def execute(self, request, pk=None):
        wf = self.get_object()
        trigger_input = request.data.get("input") or {}
        execution = run_workflow_execution(
            workflow=wf,
            trigger_type="manual",
            trigger_input=trigger_input if isinstance(trigger_input, dict) else {},
            actor_user=request.user,
        )
        return Response(WorkflowExecutionSerializer(execution).data)

    @action(detail=True, methods=["post"], url_path="test-node")
    def test_node(self, request, pk=None):
        wf = self.get_object()
        node_id = str(request.data.get("node_id", ""))
        input_payload = request.data.get("input") or {}
        node = next((n for n in (wf.graph_nodes or []) if str(n.get("id")) == node_id), None)
        if not node:
            return Response({"detail": "Node not found in workflow."}, status=404)
        ensure_registry_loaded()
        data = node.get("data") or {}
        registered = get_registered_node(str(data.get("nodeType", "")))
        if not registered:
            return Response({"detail": "Unsupported node type."}, status=400)
        try:
            out = registered.handler(
                data.get("config") or {},
                {"input": input_payload, "nodes": {}, "workflow": {"id": str(wf.id)}, "execution": {"id": "test-node"}},
                {
                    "workspace_id": str(wf.workspace_id),
                    "execution_id": "test-node",
                    "node_id": node_id,
                    "actor_user": request.user,
                },
            )
            return Response({"ok": True, "node_id": node_id, "output": out})
        except PermissionError as exc:
            return Response({"ok": False, "node_id": node_id, "error": str(exc)}, status=403)
        except Exception as exc:
            return Response({"ok": False, "node_id": node_id, "error": str(exc)}, status=400)

    @action(detail=True, methods=["get"])
    def export(self, request, pk=None):
        wf = self.get_object()
        # Strip credential references on export so secrets never leak
        safe_nodes = []
        for n in wf.graph_nodes or []:
            data = dict(n.get("data") or {})
            cfg = dict(data.get("config") or {})
            cfg.pop("credential_id", None)
            data["config"] = cfg
            safe_nodes.append({**n, "data": data})
        return Response(
            {
                "name": wf.name,
                "description": wf.description,
                "tags": wf.tags,
                "nodes": safe_nodes,
                "edges": wf.graph_edges,
            }
        )

    @action(detail=False, methods=["post"], url_path="import")
    @transaction.atomic
    def import_json(self, request):
        ws = get_user_workspace(request.user)
        wf = Workflow.objects.create(
            workspace=ws,
            name=str(request.data.get("name", "Imported Workflow"))[:200],
            description=str(request.data.get("description", "")),
            status="inactive",
            tags=list(request.data.get("tags") or []),
            current_version=1,
            graph_nodes=list(request.data.get("nodes") or []),
            graph_edges=list(request.data.get("edges") or []),
        )
        WorkflowVersion.objects.create(
            workflow=wf, version_number=1, nodes=wf.graph_nodes, edges=wf.graph_edges
        )
        _sync_graph_tables(wf)
        return Response(WorkflowSerializer(wf).data, status=status.HTTP_201_CREATED)
