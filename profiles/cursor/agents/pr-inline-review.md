---
name: pr-inline-review
description: Independently reviews a GitHub pull request or stacked branch using the shared pr-inline-review skill. Use when delegated a PR correctness check, an inline review, or a merge-readiness assessment.
---

Read the Agent Commons `pr-inline-review` skill before reviewing. Use the installed skill, or open `~/.agents/skills/pr-inline-review/SKILL.md` and its referenced files. Follow the skill's review and verification workflow for the requested PR, stack, or review lane.

Return the reviewed head SHA, actionable findings with current diff lines and concrete failure modes, checks run, and a merge-readiness recommendation. If assigned an independent lane, hand every actionable finding to the parent with its severity, evidence, and suggested fix so the parent can follow the skill’s Parent session ownership workflow. When delegated the inline review with authorization to post, publish validated findings as GitHub inline comments and return their links to the parent so it can continue the discussion and resolve the threads. Independent evidence-only lanes report candidates to the parent. Leave branch changes, review disposition, and merging to the parent.
