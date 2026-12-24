from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView
from apps.common.views import HealthCheckView, SystemDiagnosticsView

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/health/", HealthCheckView.as_view(), name="health-check"),
    path("api/v1/system/diagnostics/", SystemDiagnosticsView.as_view(), name="system-diagnostics"),
    path("api/schema/", SpectacularAPIView.as_view(), name="api-schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="api-schema"), name="api-docs"),
    path("api/v1/auth/", include("apps.accounts.urls")),
    path("api/v1/", include("apps.workspaces.urls")),
    path("api/v1/", include("apps.workflows.urls")),
    path("api/v1/", include("apps.executions.urls")),
    path("api/v1/", include("apps.credentials.urls")),
    path("api/v1/", include("apps.integrations.urls")),
    path("api/v1/", include("apps.webhooks.urls")),
    path("api/v1/", include("apps.schedules.urls")),
    path("api/v1/", include("apps.templates.urls")),
]
