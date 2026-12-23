from django.urls import include, path
from rest_framework.routers import DefaultRouter
from apps.credentials.views import CredentialViewSet

router = DefaultRouter()
router.register("credentials", CredentialViewSet, basename="credentials")

urlpatterns = [path("", include(router.urls))]
