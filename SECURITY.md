# Security Policy

## Reporting a vulnerability

Please don't report security issues in public issues or pull requests.

Report them privately through GitHub's
[private vulnerability reporting](https://github.com/SkeLLLa/fast-rbac/security/advisories/new)
for [SkeLLLa/fast-rbac](https://github.com/SkeLLLa/fast-rbac).
Include the affected version, a minimal role configuration and the calls that reproduce the problem.

## Acknowledgements

- Nuryudi BREAKDOWN ([@bakayaroww](https://github.com/bakayaroww)) reported the role inheritance crash
  (wildcard checks on inherit-only roles, and a parent role declared after its child).
