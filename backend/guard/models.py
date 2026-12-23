from django.db import models


class ProviderProof(models.Model):
    """The identity provider has proven a second factor for this session (guard/policy/proof.py).

    Without a row a session needs a second factor of guard's own. The token itself is never stored,
    only the digest that knox stores as well.
    """

    digest = models.CharField(primary_key=True, max_length=128)
    created = models.DateTimeField(auto_now_add=True)
