# Contributing to SF RuleStudio

Thank you for your interest in contributing to **SF RuleStudio**. Contributions from Salesforce developers, PMD users, accessibility advocates, and the wider open-source community are welcome.

SF RuleStudio helps developers create and configure PMD rulesets for Salesforce code-quality analysis. Contributions should keep the project useful, understandable, accessible, and dependable.

## Ways to contribute

- Report bugs or unexpected behaviour.
- Suggest features or improvements to the ruleset-generation workflow.
- Improve documentation, examples, and guidance.
- Fix defects or implement approved enhancements.
- Improve accessibility, usability, and browser compatibility.
- Review open issues and pull requests.

## Before you start

1. Search existing issues to check whether the problem or idea has already been reported.
2. For substantial changes, open an issue first to discuss the proposed approach.
3. For security vulnerabilities, do **not** create a public issue. Follow [SECURITY.md](SECURITY.md).
4. Keep changes focused and explain the user problem they solve.

## Development workflow

1. Fork the repository and create a branch from the default branch.
2. Make your changes in the relevant source files.
3. Test the affected functionality locally and in the supported browser(s) you can access.
4. Check that the generated PMD XML is valid and that existing configuration options continue to work.
5. Update documentation or examples when behaviour changes.
6. Commit your changes with a clear, descriptive message.
7. Open a pull request against the default branch.

Suggested branch names:

- `fix/short-description`
- `feature/short-description`
- `docs/short-description`
- `accessibility/short-description`

## Pull request checklist

Please include the following in your pull request:

- [ ] The change has a clear description and rationale.
- [ ] Related issue(s) are linked, where applicable.
- [ ] Existing behaviour has not been unintentionally broken.
- [ ] Generated PMD XML has been checked for correctness.
- [ ] Documentation and examples have been updated where needed.
- [ ] Accessibility has been considered, including keyboard use and clear labels.
- [ ] No credentials, tokens, private customer data, or other secrets are included.
- [ ] Screenshots or a short recording are included for material UI changes, where useful.

## Coding and design expectations

- Follow the conventions already used in the part of the project you are changing.
- Prefer small, readable, maintainable changes over unnecessary rewrites.
- Keep the interface consistent with the project's existing design.
- Use semantic HTML and accessible form controls.
- Provide clear validation and error messages.
- Avoid adding dependencies unless they provide a clear benefit; explain new dependencies in the pull request.
- Do not claim that a PMD rule, configuration, or browser environment is supported unless it has been verified.

## Reporting bugs and requesting features

Use the repository's GitHub issue templates:

- **Bug report** for reproducible defects.
- **Feature request** for new capabilities or workflow improvements.

Include enough detail for another contributor to understand and reproduce the issue. Do not include confidential source code, credentials, or customer information.

## Community standards

All contributors are expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Questions

For project questions and contribution discussions, open a GitHub Discussion if enabled for the repository, or create an issue using the most appropriate template.
