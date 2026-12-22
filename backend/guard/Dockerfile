# Upstream's backend image plus this folder, nothing else (AD-17). Build it in backend/:
#   docker build -f guard/Dockerfile -t <name> .
# A new release changes the tag and the digest in the FROM line together.
FROM ghcr.io/intuitem/ciso-assistant-community/backend:v4.5.0@sha256:dea0c18bb367a61e414db1c09e31ad2eb4cd0cee0f1e7d0f0c951592df0c9df2

COPY guard/ /code/guard/

# For web, worker and every manage.py call, also in docker exec (AD-1).
ENV DJANGO_SETTINGS_MODULE=guard.settings

# "web" or "worker"
ENTRYPOINT ["bash", "/code/guard/start.sh"]
CMD ["web"]
