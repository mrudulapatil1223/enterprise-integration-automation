# Known limitations and future enhancements

- Demo accounts and in-process sessions suit a local portfolio application. Restarting the API invalidates active sessions. Future work could integrate a real identity provider.
- Connection reachability, execution and delivery are simulated inside the application. The current implementation represents connector categories and failure modes without network activity.
- Removing an integration also removes its execution records. A production monitoring system would retain an independent execution ledger.
- The processing loop targets a small demo database. A future version could use a separate worker, row leasing and operational metrics.
- Historical local validation used a temporary native PostgreSQL 19 beta instance on Windows because Docker was unavailable. The Compose configuration targets PostgreSQL 17. In the current publication review, Docker was unavailable and no PostgreSQL service was listening, so Compose/PostgreSQL 17 and the hosted workflow still need validation in their respective environments.
