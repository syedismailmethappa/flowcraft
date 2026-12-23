from django.urls import path
from apps.integrations.views import IntegrationStatusView, IntegrationTestConnectionView

urlpatterns = [
    path("integrations/", IntegrationStatusView.as_view(), name="integrations-status"),
    path("integrations/test/", IntegrationTestConnectionView.as_view(), name="integrations-test"),
]
