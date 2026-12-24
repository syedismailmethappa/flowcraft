from django.urls import include, path
from rest_framework.routers import DefaultRouter
from apps.schedules.views import ExternalScheduleDispatchView, ScheduleViewSet

router = DefaultRouter()
router.register("schedules", ScheduleViewSet, basename="schedules")

urlpatterns = [
    path("schedules/external-dispatch/", ExternalScheduleDispatchView.as_view(), name="schedule-external-dispatch"),
    path("", include(router.urls)),
]
