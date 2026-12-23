from apps.workspaces.models import WorkspaceMembership


def get_user_workspace(user):
    membership = (
        WorkspaceMembership.objects.select_related("workspace")
        .filter(user=user)
        .order_by("created_at")
        .first()
    )
    return membership.workspace if membership else None
