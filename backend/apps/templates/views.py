from rest_framework import serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.common.workspace import get_user_workspace
from apps.templates.models import WorkflowTemplate
from apps.workflows.models import Workflow, WorkflowVersion
from apps.workflows.serializers import WorkflowSerializer


class WorkflowTemplateSerializer(serializers.ModelSerializer):
    class Meta:
        model = WorkflowTemplate
        fields = [
            "id",
            "slug",
            "name",
            "category",
            "description",
            "difficulty",
            "tags",
            "required_credentials",
            "nodes",
            "edges",
        ]


class WorkflowTemplateViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = WorkflowTemplateSerializer
    permission_classes = [IsAuthenticated]
    lookup_field = "slug"
    queryset = WorkflowTemplate.objects.all()

    @action(detail=True, methods=["post"])
    def clone(self, request, slug=None):
        tpl = self.get_object()
        ws = get_user_workspace(request.user)
        wf = Workflow.objects.create(
            workspace=ws,
            name=tpl.name,
            description=tpl.description,
            status="inactive",
            tags=list(tpl.tags or []),
            current_version=1,
            graph_nodes=list(tpl.nodes or []),
            graph_edges=list(tpl.edges or []),
        )
        WorkflowVersion.objects.create(
            workflow=wf, version_number=1, nodes=wf.graph_nodes, edges=wf.graph_edges
        )
        return Response(WorkflowSerializer(wf).data, status=status.HTTP_201_CREATED)
