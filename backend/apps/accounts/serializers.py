from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers
from apps.accounts.models import User, UserPreference
from apps.workspaces.models import WorkspaceMembership


class UserProfileSerializer(serializers.ModelSerializer):
    timezone = serializers.SerializerMethodField()
    workspace_id = serializers.SerializerMethodField()
    workspace_name = serializers.SerializerMethodField()
    role = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ["id", "email", "full_name", "is_email_verified", "timezone", "workspace_id", "workspace_name", "role"]

    def _membership(self, obj):
        return WorkspaceMembership.objects.select_related("workspace").filter(user=obj).order_by("created_at").first()

    def get_timezone(self, obj):
        pref = UserPreference.objects.filter(user=obj).first()
        return pref.timezone if pref else "Asia/Kolkata"

    def get_workspace_id(self, obj):
        m = self._membership(obj)
        return str(m.workspace_id) if m else ""

    def get_workspace_name(self, obj):
        m = self._membership(obj)
        return m.workspace.name if m else ""

    def get_role(self, obj):
        m = self._membership(obj)
        return m.role if m else "member"


class RegisterSerializer(serializers.Serializer):
    email = serializers.EmailField()
    full_name = serializers.CharField(max_length=150)
    password = serializers.CharField(write_only=True, min_length=10)
    workspace_name = serializers.CharField(max_length=150, required=False, allow_blank=True)

    def validate_email(self, value: str) -> str:
        email = value.lower().strip()
        if User.objects.filter(email=email).exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return email

    def validate_password(self, value: str) -> str:
        validate_password(value)
        return value
