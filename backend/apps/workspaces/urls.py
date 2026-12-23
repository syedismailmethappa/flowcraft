from django.urls import include, path
from rest_framework.routers import DefaultRouter
from apps.workspaces.views import ActivityLogViewSet, DashboardStatsView, NotificationViewSet

router = DefaultRouter()
router.register("activity", ActivityLogViewSet, basename="activity")
router.register("notifications", NotificationViewSet, basename="notifications")

urlpatterns = [
    path("dashboard/stats/", DashboardStatsView.as_view(), name="dashboard-stats"),
    path("", include(router.urls)),
]
