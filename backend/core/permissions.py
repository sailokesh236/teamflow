from rest_framework.permissions import BasePermission, SAFE_METHODS
from .models import Membership

class IsCompanyMember(BasePermission):
    def has_permission(self, request, view):
        company_id = view.kwargs.get('company_id') or request.data.get('company') or request.query_params.get('company')
        return bool(company_id and Membership.objects.filter(company_id=company_id, user=request.user).exists())

class CanManageCompany(BasePermission):
    def has_permission(self, request, view):
        company_id = view.kwargs.get('company_id') or request.data.get('company') or request.query_params.get('company')
        if not company_id: return False
        return Membership.objects.filter(company_id=company_id, user=request.user, role__in=[Membership.Role.COMPANY_ADMIN, Membership.Role.MANAGER]).exists()
