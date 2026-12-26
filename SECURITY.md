# Security

Report a vulnerability privately through [GitHub's private vulnerability reporting](https://github.com/priemskiyyy/dial/security/advisories/new), not in a public issue. Include the version and the smallest example that shows the problem, with secrets, addresses and personal data removed.

Dial holds the secret of another company, so it is for servers only. It sends the secret to the origin in `url` and to nobody else: it follows no redirect, and no next page at another origin. It never puts the secret, an address or the value of a field into an error itself. **Two things it cannot promise**, and both may hold personal data: the text of an answer that nobody expected stands in the error, up to 200 characters, and so does what your schema library says about a wrong field. Valibot and Zod 3 may repeat the value there.
