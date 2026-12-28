
from django.contrib.auth import get_user_model
from rest_framework import serializers

from .models import (
    Company,
    Membership,
    Team,
    Project,
    Task,
    TaskComment,
    ActivityLog,
)

User = get_user_model()


class UserBriefSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "username", "email"]


class CompanySerializer(serializers.ModelSerializer):
    class Meta:
        model = Company
        fields = ["id", "name", "slug", "created_at"]
        read_only_fields = ["id", "created_at"]


class MembershipSerializer(serializers.ModelSerializer):
    user_detail = UserBriefSerializer(source="user", read_only=True)

    class Meta:
        model = Membership
        fields = ["id", "user", "user_detail", "role", "joined_at"]
        read_only_fields = ["id", "joined_at", "user_detail"]


class TeamSerializer(serializers.ModelSerializer):
    members_detail = UserBriefSerializer(
        source="members",
        many=True,
        read_only=True,
    )

    class Meta:
        model = Team
        fields = [
            "id",
            "company",
            "name",
            "members",
            "members_detail",
            "created_at",
        ]
        read_only_fields = ["id", "company", "created_at"]

    def validate_members(self, users):
        view = self.context.get("view")
        company_id = view.kwargs.get("company_id") if view else None

        if company_id is None:
            raise serializers.ValidationError(
                "Company context is required."
            )

        valid_user_ids = set(
            Membership.objects.filter(
                company_id=company_id,
                user__in=users,
            ).values_list("user_id", flat=True)
        )

        invalid_users = [
            user.id for user in users
            if user.id not in valid_user_ids
        ]

        if invalid_users:
            raise serializers.ValidationError(
                "All team members must belong to this company."
            )

        return users


class ProjectSerializer(serializers.ModelSerializer):
    class Meta:
        model = Project
        fields = [
            "id",
            "company",
            "team",
            "name",
            "description",
            "created_by",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "company",
            "created_by",
            "created_at",
        ]


class TaskSerializer(serializers.ModelSerializer):
    assignee_detail = UserBriefSerializer(
        source="assignee",
        read_only=True,
    )

    class Meta:
        model = Task
        fields = [
            "id",
            "company",
            "project",
            "title",
            "description",
            "status",
            "priority",
            "assignee",
            "assignee_detail",
            "created_by",
            "due_date",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "company",
            "created_by",
            "created_at",
            "updated_at",
            "assignee_detail",
        ]


class CommentSerializer(serializers.ModelSerializer):
    class Meta:
        model = TaskComment
        fields = [
            "id",
            "task",
            "author",
            "body",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "task",
            "author",
            "created_at",
        ]


class ActivitySerializer(serializers.ModelSerializer):
    actor_name = serializers.CharField(
        source="actor.username",
        read_only=True,
    )

    class Meta:
        model = ActivityLog
        fields = [
            "id",
            "actor",
            "actor_name",
            "action",
            "entity_type",
            "entity_id",
            "details",
            "created_at",
        ]
