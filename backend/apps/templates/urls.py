from django.urls import include, path
from rest_framework.routers import DefaultRouter
from apps.templates.views import WorkflowTemplateViewSet

router = DefaultRouter()
router.register("templates", WorkflowTemplateViewSet, basename="templates")

urlpatterns = [path("", include(router.urls))]
