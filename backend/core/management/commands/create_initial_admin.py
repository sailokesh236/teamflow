
import os

from django.core.management.base import BaseCommand, CommandError
from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils.text import slugify

from core.models import Company, Membership


class Command(BaseCommand):
    help = "Create the initial TeamFlow administrator and workspace."

    @transaction.atomic
    def handle(self, *args, **options):
        username = os.getenv("DJANGO_SUPERUSER_USERNAME")
        email = os.getenv("DJANGO_SUPERUSER_EMAIL")
        password = os.getenv("DJANGO_SUPERUSER_PASSWORD")

        if not all([username, email, password]):
            raise CommandError("Initial admin environment variables are missing.")

        User = get_user_model()

        user, created = User.objects.get_or_create(
            username=username,
            defaults={
                "email": email,
                "is_staff": True,
                "is_superuser": True,
                "is_active": True,
            },
        )

        if created:
            user.set_password(password)
            user.save()
            self.stdout.write(self.style.SUCCESS("Admin account created."))
        else:
            user.is_staff = True
            user.is_superuser = True
            user.is_active = True
            user.save()
            self.stdout.write("Existing admin account enabled.")

        company, _ = Company.objects.get_or_create(
            slug=slugify("Sai Technologies"),
            defaults={"name": "Sai Technologies"},
        )

        Membership.objects.get_or_create(
            company=company,
            user=user,
            defaults={"role": Membership.Role.COMPANY_ADMIN},
        )

        self.stdout.write(
            self.style.SUCCESS("Sai Technologies workspace is ready.")
        )
