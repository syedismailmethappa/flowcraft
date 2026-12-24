from rest_framework import serializers
from apps.workflows.models import Workflow


class WorkflowSerializer(serializers.ModelSerializer):
    nodes = serializers.JSONField(source="graph_nodes", required=False)
    edges = serializers.JSONField(source="graph_edges", required=False)
    version = serializers.IntegerField(source="current_version", read_only=True)
    node_count = serializers.SerializerMethodField()

    class Meta:
        model = Workflow
        fields = [
            "id",
            "name",
            "description",
            "status",
            "tags",
            "version",
            "nodes",
            "edges",
            "node_count",
            "last_execution_at",
            "last_execution_status",
            "created_at",
            "updated_at",
        ]

    def get_node_count(self, obj) -> int:
        return len(obj.graph_nodes or [])

    def validate_nodes(self, nodes):
        if not isinstance(nodes, list):
            raise serializers.ValidationError("Nodes must be a list.")

        request = self.context.get("request")
        if not request or not getattr(request, "user", None) or not request.user.is_authenticated:
            return nodes

        from apps.common.email_validation import validate_email_address
        from apps.common.workspace import get_user_workspace
        from apps.credentials.models import Credential
        from apps.integrations.services import normalize_gemini_model
        from engine.graph import GEMINI_NODE_TYPES, NODE_CREDENTIAL_REQUIREMENTS

        ws = get_user_workspace(request.user)
        if not ws:
            return nodes

        for node in nodes:
            if not isinstance(node, dict):
                continue
            data = node.get("data") or {}
            node_type = str(data.get("nodeType", ""))
            label = str(data.get("label") or node_type)
            config = data.get("config") or {}

            if node_type in GEMINI_NODE_TYPES and isinstance(config, dict) and "model" in config:
                try:
                    config["model"] = normalize_gemini_model(config.get("model"), allow_empty=True)
                except ValueError as exc:
                    raise serializers.ValidationError(f'Node "{label}": {exc}') from exc

            if node_type in {"gmail_send", "console_email"} and isinstance(config, dict):
                if "to" in config:
                    try:
                        validate_email_address(
                            config.get("to"),
                            field_name="Recipient email (To)",
                            allow_empty=False,
                            allow_template=True,
                        )
                    except ValueError as exc:
                        raise serializers.ValidationError(f'Node "{label}": {exc}') from exc
                if node_type == "gmail_send" and config.get("reply_to"):
                    try:
                        validate_email_address(
                            config.get("reply_to"),
                            field_name="Reply-To email",
                            allow_empty=True,
                            allow_template=True,
                        )
                    except ValueError as exc:
                        raise serializers.ValidationError(f'Node "{label}": {exc}') from exc

            cred_id = str(config.get("credential_id") or "").strip() if isinstance(config, dict) else ""
            if not cred_id:
                # Allow empty credential_id on draft save; validate/execute enforces fallback auth
                continue

            try:
                cred = Credential.objects.filter(id=cred_id, workspace=ws).first()
            except Exception:
                cred = None

            if not cred:
                raise serializers.ValidationError(
                    f'Node "{label}" references a credential that does not exist in your workspace.'
                )

            req = NODE_CREDENTIAL_REQUIREMENTS.get(node_type)
            if req and cred.credential_type != req[0]:
                raise serializers.ValidationError(
                    f'Node "{label}" has a credential type mismatch for "{req[1]}" (expected {req[0]}).'
                )

        return nodes
