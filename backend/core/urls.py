
from django.urls import path

from .views import (
    RegisterCompanyView,
    MyCompaniesView,
    MemberListView,
    MembershipRoleView,
    TeamListCreate,
    ProjectListCreate,
    TaskListCreate,
    TaskDetailView,
    ActivityListView,
    CommentListCreate,
)

urlpatterns = [
    path("companies/", RegisterCompanyView.as_view()),
    path("companies/mine/", MyCompaniesView.as_view()),

    path("companies/<int:company_id>/members/", MemberListView.as_view()),
    path(
        "companies/<int:company_id>/members/<int:membership_id>/",
        MembershipRoleView.as_view(),
    ),

    path("companies/<int:company_id>/teams/", TeamListCreate.as_view()),
    path("companies/<int:company_id>/projects/", ProjectListCreate.as_view()),

    path("companies/<int:company_id>/tasks/", TaskListCreate.as_view()),
    path(
        "companies/<int:company_id>/tasks/<int:task_id>/",
        TaskDetailView.as_view(),
    ),

    path(
        "companies/<int:company_id>/tasks/<int:task_id>/comments/",
        CommentListCreate.as_view(),
    ),
    path("companies/<int:company_id>/activity/", ActivityListView.as_view()),
]
