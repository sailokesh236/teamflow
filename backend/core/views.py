
from django.contrib.auth import get_user_model
from django.db import transaction

from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.exceptions import PermissionDenied, ValidationError

from .models import (
    Company,
    Membership,
    Team,
    Project,
    Task,
    TaskComment,
    ActivityLog,
)

from .serializers import (
    CompanySerializer,
    MembershipSerializer,
    TeamSerializer,
    ProjectSerializer,
    TaskSerializer,
    CommentSerializer,
    ActivitySerializer,
)

User = get_user_model()


# COMMON HELPERS

def membership(user, company_id):
    try:
        return Membership.objects.select_related("company").get(
            user=user,
            company_id=company_id,
        )
    except Membership.DoesNotExist:
        raise PermissionDenied(
            "You are not a member of this company."
        )


def require_role(user, company_id, roles):
    member = membership(user, company_id)

    if member.role not in roles:
        raise PermissionDenied(
            "Your role cannot perform this action."
        )

    return member


def log(company, actor, action, obj, details=None):
    ActivityLog.objects.create(
        company=company,
        actor=actor,
        action=action,
        entity_type=obj.__class__.__name__.lower(),
        entity_id=obj.pk,
        details=details or {},
    )


ADMIN = Membership.Role.COMPANY_ADMIN
MANAGER = Membership.Role.MANAGER
EMPLOYEE = Membership.Role.EMPLOYEE

MANAGEMENT_ROLES = [ADMIN, MANAGER]


# COMPANY REGISTRATION

class RegisterCompanyView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @transaction.atomic
    def post(self, request):
        serializer = CompanySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        company = serializer.save()

        Membership.objects.create(
            company=company,
            user=request.user,
            role=ADMIN,
        )

        return Response(
            {
                "company": CompanySerializer(company).data,
                "role": ADMIN,
            },
            status=status.HTTP_201_CREATED,
        )


# MY COMPANIES

class MyCompaniesView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        memberships = Membership.objects.filter(
            user=request.user
        ).select_related("company")

        data = []

        for item in memberships:
            company_data = CompanySerializer(item.company).data
            company_data["role"] = item.role
            company_data["current_user_id"] = request.user.id
            data.append(company_data)

        return Response(data)


# COMPANY MEMBERS

class MemberListView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, company_id):
        membership(request.user, company_id)

        queryset = Membership.objects.filter(
            company_id=company_id
        ).select_related("user")

        return Response(
            MembershipSerializer(queryset, many=True).data
        )

    @transaction.atomic
    def post(self, request, company_id):
        admin_member = require_role(
            request.user,
            company_id,
            [ADMIN],
        )

        email = request.data.get("email", "").strip().lower()

        if not email:
            raise ValidationError({
                "email": "Email is required."
            })

        try:
            user = User.objects.get(email__iexact=email)
        except User.DoesNotExist:
            raise ValidationError({
                "email": "Create an account for this user first."
            })

        if not user.is_active:
            raise ValidationError({
                "email": "This user account is inactive."
            })

        role = request.data.get("role", EMPLOYEE)

        if role not in [MANAGER, EMPLOYEE]:
            raise ValidationError({
                "role": "Only MANAGER or EMPLOYEE can be assigned."
            })

        member, created = Membership.objects.get_or_create(
            company_id=company_id,
            user=user,
            defaults={"role": role},
        )

        if not created:
            raise ValidationError({
                "email": "User is already a member."
            })

        log(
            admin_member.company,
            request.user,
            "member.added",
            member,
            {
                "name": user.username or user.email,
                "email": user.email,
                "role": role,
            },
        )

        return Response(
            MembershipSerializer(member).data,
            status=status.HTTP_201_CREATED,
        )


class MembershipRoleView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @transaction.atomic
    def patch(self, request, company_id, membership_id):
        require_role(request.user, company_id, [ADMIN])

        try:
            member = Membership.objects.select_for_update().select_related(
                "company",
                "user",
            ).get(
                pk=membership_id,
                company_id=company_id,
            )
        except Membership.DoesNotExist:
            raise ValidationError("Membership not found.")

        if member.user_id == request.user.id:
            raise PermissionDenied(
                "You cannot change your own company role."
            )

        role = request.data.get("role")

        if role not in [MANAGER, EMPLOYEE]:
            raise ValidationError({
                "role": "Invalid role."
            })

        if member.role == ADMIN:
            admin_count = Membership.objects.filter(
                company_id=company_id,
                role=ADMIN,
            ).count()

            if admin_count <= 1:
                raise ValidationError(
                    "A company must have at least one administrator."
                )

        old_role = member.role
        member.role = role
        member.save(update_fields=["role"])

        log(
            member.company,
            request.user,
            "member.role_changed",
            member,
            {
                "name": member.user.username or member.user.email,
                "from": old_role,
                "to": role,
            },
        )

        return Response(
            MembershipSerializer(member).data
        )


# GENERIC COMPANY-SCOPED APIs

class CompanyScopedListCreate(APIView):
    permission_classes = [permissions.IsAuthenticated]

    model = None
    serializer = None
    create_roles = MANAGEMENT_ROLES

    def get(self, request, company_id):
        membership(request.user, company_id)

        queryset = self.model.objects.filter(
            company_id=company_id
        )

        return Response(
            self.serializer(
                queryset,
                many=True,
                context={"request": request, "view": self},
            ).data
        )

    def post(self, request, company_id):
        require_role(
            request.user,
            company_id,
            self.create_roles,
        )

        serializer = self.serializer(
            data=request.data,
            context={"request": request, "view": self},
        )
        serializer.is_valid(raise_exception=True)

        if self.model == Project:
            team = serializer.validated_data.get("team")

            if team and team.company_id != int(company_id):
                raise ValidationError({
                    "team": "Team belongs to another company."
                })

            obj = serializer.save(
                company_id=company_id,
                created_by=request.user,
            )

        else:
            obj = serializer.save(company_id=company_id)

        object_name = getattr(
            obj,
            "name",
            getattr(obj, "title", str(obj.pk)),
        )

        log(
            obj.company,
            request.user,
            f"{self.model.__name__.lower()}.created",
            obj,
            {
                "name": object_name,
                "title": object_name,
            },
        )

        return Response(
            self.serializer(obj).data,
            status=status.HTTP_201_CREATED,
        )


class TeamListCreate(CompanyScopedListCreate):
    model = Team
    serializer = TeamSerializer


class ProjectListCreate(CompanyScopedListCreate):
    model = Project
    serializer = ProjectSerializer


# TASKS

class TaskListCreate(CompanyScopedListCreate):
    model = Task
    serializer = TaskSerializer

    def get(self, request, company_id):
        membership(request.user, company_id)

        queryset = Task.objects.filter(
            company_id=company_id
        ).select_related("project", "assignee")

        if request.query_params.get("assigned_to_me") == "true":
            queryset = queryset.filter(assignee=request.user)

        if request.query_params.get("status"):
            queryset = queryset.filter(
                status=request.query_params["status"]
            )

        return Response(
            self.serializer(queryset, many=True).data
        )

    @transaction.atomic
    def post(self, request, company_id):
        require_role(
            request.user,
            company_id,
            MANAGEMENT_ROLES,
        )

        serializer = self.serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        project = serializer.validated_data["project"]

        if project.company_id != int(company_id):
            raise ValidationError({
                "project": "Project belongs to another company."
            })

        assignee = serializer.validated_data.get("assignee")

        if assignee and not Membership.objects.filter(
            company_id=company_id,
            user=assignee,
        ).exists():
            raise ValidationError({
                "assignee": "Assignee is not a member of this company."
            })

        task = serializer.save(
            company_id=company_id,
            created_by=request.user,
        )

        log(
            task.company,
            request.user,
            "task.created",
            task,
            {
                "title": task.title,
                "project": task.project.name,
            },
        )

        return Response(
            self.serializer(task).data,
            status=status.HTTP_201_CREATED,
        )


class TaskDetailView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get_object(self, request, company_id, task_id):
        membership(request.user, company_id)

        try:
            return Task.objects.select_related(
                "project",
                "assignee",
            ).get(
                pk=task_id,
                company_id=company_id,
            )
        except Task.DoesNotExist:
            raise ValidationError("Task not found.")

    def patch(self, request, company_id, task_id):
        task = self.get_object(
            request,
            company_id,
            task_id,
        )
        member = membership(request.user, company_id)

        if member.role == EMPLOYEE:
            if task.assignee_id != request.user.id:
                raise PermissionDenied(
                    "Employees can update only tasks assigned to them."
                )

            if set(request.data.keys()) != {"status"}:
                raise PermissionDenied(
                    "Employees can only update task status."
                )

        old_values = {
            "status": task.status,
            "assignee_id": task.assignee_id,
            "priority": task.priority,
        }

        serializer = TaskSerializer(
            task,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)

        project = serializer.validated_data.get(
            "project",
            task.project,
        )

        if project.company_id != int(company_id):
            raise ValidationError({
                "project": "Cross-company project assignment is not allowed."
            })

        assignee = serializer.validated_data.get(
            "assignee",
            task.assignee,
        )

        if assignee and not Membership.objects.filter(
            company_id=company_id,
            user=assignee,
        ).exists():
            raise ValidationError({
                "assignee": "Assignee is not a member of this company."
            })

        task = serializer.save()

        new_values = {
            "status": task.status,
            "assignee_id": task.assignee_id,
            "priority": task.priority,
        }

        changed_fields = [
            field
            for field in old_values
            if old_values[field] != new_values[field]
        ]

        action = (
            "task.status_updated"
            if changed_fields == ["status"]
            else "task.updated"
        )

        log(
            task.company,
            request.user,
            action,
            task,
            {
                "title": task.title,
                "before": old_values,
                "after": new_values,
                "changed_fields": changed_fields,
            },
        )

        return Response(
            TaskSerializer(task).data
        )

    def delete(self, request, company_id, task_id):
        task = self.get_object(
            request,
            company_id,
            task_id,
        )

        require_role(
            request.user,
            company_id,
            MANAGEMENT_ROLES,
        )

        log(
            task.company,
            request.user,
            "task.deleted",
            task,
            {"title": task.title},
        )

        task.delete()

        return Response(
            status=status.HTTP_204_NO_CONTENT
        )


# ACTIVITY

class ActivityListView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, company_id):
        membership(request.user, company_id)

        queryset = ActivityLog.objects.filter(
            company_id=company_id
        ).select_related("actor").order_by("-created_at")[:100]

        return Response(
            ActivitySerializer(queryset, many=True).data
        )


# TASK COMMENTS

class CommentListCreate(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, company_id, task_id):
        membership(request.user, company_id)

        if not Task.objects.filter(
            pk=task_id,
            company_id=company_id,
        ).exists():
            raise ValidationError("Task not found.")

        comments = TaskComment.objects.filter(
            task_id=task_id,
            company_id=company_id,
        ).select_related("author")

        return Response(
            CommentSerializer(comments, many=True).data
        )

    @transaction.atomic
    def post(self, request, company_id, task_id):
        membership(request.user, company_id)

        try:
            task = Task.objects.select_related("company").get(
                pk=task_id,
                company_id=company_id,
            )
        except Task.DoesNotExist:
            raise ValidationError("Task not found.")

        serializer = CommentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        comment = serializer.save(
            company_id=company_id,
            task=task,
            author=request.user,
        )

        log(
            task.company,
            request.user,
            "comment.created",
            comment,
            {
                "task_id": task.id,
                "task_title": task.title,
            },
        )

        return Response(
            CommentSerializer(comment).data,
            status=status.HTTP_201_CREATED,
        )
