from django.contrib import admin
from .models import Company, Membership, Team, Project, Task, TaskComment, ActivityLog
admin.site.register([Company,Membership,Team,Project,Task,TaskComment,ActivityLog])
