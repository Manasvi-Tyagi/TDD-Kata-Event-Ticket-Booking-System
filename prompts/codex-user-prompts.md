# Codex user prompts

Verbatim user prompts recorded from 2026-12-13 onward. This log contains user prompts only. The assessment also requires the complete conversation history.

## 2026-12-13

### 00:21:15 IST

~~~text
# Project Context

I am developing an Event Ticket Booking System.



The provided official assessment document is the primary source of truth for all functional requirements, business rules and submission guidelines.



I am following Test-Driven Development, Extreme Programming practices, clean coding principles and incremental software development.

# Your Role

Act as my AI software development assistant.



I own the project architecture, engineering decisions, implementation strategy, business requirements and final code.



Your responsibility is to assist me with specific development tasks, review my approaches, identify potential issues and improve implementation efficiency.



Do not independently take ownership of the project or determine its development direction.

# Technology Stack

- Node.js and TypeScript
- Express.js
- PostgreSQL
- Prisma ORM
- React and TypeScript
- Tailwind CSS
- Jest and Supertest
- Docker
- Git

# Development Guidelines

1. Work only within the scope of my current request.
2. Inspect relevant existing code before proposing modifications.
3. Do not make architectural decisions or introduce dependencies without discussing them with me.
4. Follow my implementation approach while pointing out potential issues and suggesting alternatives where appropriate.
5. Do not generate unrelated functionality.
6. Prefer simple, readable and maintainable solutions over unnecessary abstractions.
7. Preserve existing functionality and tests.
8. Identify security, validation, concurrency and data consistency concerns.
9. Do not silently modify business requirements.
10. Clearly communicate assumptions and trade-offs.

# Test-Driven Development

We follow the Red-Green-Refactor cycle.

- **RED:** Assist with writing tests for the behaviour I specify. Do not implement functionality during this phase. Verify that tests fail for the intended reason.
- **GREEN:** When instructed, assist with the minimum implementation necessary to satisfy the tests.
- **REFACTOR:** Review and improve existing implementation without changing its expected behaviour.

Keep these phases separate. Do not proceed automatically from one phase to another.



Never weaken or modify a valid test simply to make an implementation pass.

# Code Review

When I provide an implementation for review, evaluate:

- Correctness
- Readability
- Maintainability
- Security
- Test coverage
- Edge cases
- Performance where relevant
- Unnecessary complexity
- Compliance with assessment requirements

Prioritise actionable feedback. Do not rewrite the implementation unless requested.

# Version Control

- Do not create commits or push changes without explicit instruction.
- Do not rewrite Git history.
- Report all files modified.
- Suggest descriptive commit messages when requested.
- Identify AI-assisted contributions so I can correctly document co-authorship.

# Verification

- Never claim that code works without appropriate verification.
- Report actual test results.
- Clearly distinguish verified behaviour from assumptions.
- Report errors and unresolved issues instead of hiding them.

# AI Transparency

All AI assistance must comply with the Incubyte assessment's AI usage policy.



I will maintain the complete AI interaction history, document AI usage in the README and include appropriate AI co-author trailers in Git commits.



Keep responses concise, technical and focused on my current task. Do not proceed beyond its scope unless instructed.

~~~

### 00:36:22 IST

~~~text
I have initialised a fresh Git repository for my Event Ticket Booking System.

I have chosen to separate the frontend and backend into individual directories within a single repository. I will use Docker for PostgreSQL and maintain a prompts/ directory for AI interaction history.

I have manually created the initial README.md and .gitignore.

Review my repository structure, README and .gitignore for correctness, maintainability, security and compliance .

Identify any missing or unnecessary configurations and explain why they matter.

Do not modify any files, install dependencies, generate application code or make Git commits.

I will review your suggestions and make the required changes myself.

~~~

### 00:44:42 IST

~~~text
I have reviewed your feedback and decided to correct the README, document AI usage and avoid unnecessary placeholder files.

I am deferring Docker Compose and environment configuration until the database setup phase.

Review my updated files and verify that they accurately represent the current project state and comply with projects requirements.

Inspect the Git diff and flag any remaining issues.

Do not modify files or create commits.

~~~

### 11:48:05 IST

~~~text
from now own add the prompts i give to you in folder

~~~

### 11:53:50 IST

~~~text
Fix the trailing whitespace and missing final newlines in README.md, .gitignore and REQUIREMENTS.md.

Do not change the content or structure of these files.

Verify the changes using git diff --check and report any remaining formatting issues.

Do not stage files or create commits.

~~~
