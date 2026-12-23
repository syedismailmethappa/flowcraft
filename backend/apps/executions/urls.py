from django.urls import include, path
from rest_framework.routers import DefaultRouter
from apps.executions.views import WorkflowExecutionViewSet

router = DefaultRouter()
router.register("executions", WorkflowExecutionViewSet, basename="executions")

urlpatterns = [path("", include(router.urls))]
