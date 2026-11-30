# GitHub repository settings as code (ADR-0001 #7).
# The repository is created by the owner first (to push the code); import it before the first
# apply:  terraform import github_repository.repo 3dmini-store   (see docs/setup/deploy.md)

terraform {
  required_version = ">= 1.15.0"
  required_providers {
    github = {
      source  = "integrations/github"
      version = "~> 6.13"
    }
  }
  # State in Cloudflare R2 (S3 API). Values come from backend.hcl (see backend.hcl.example).
  backend "s3" {}
}

provider "github" {
  owner = var.github_owner
}

resource "github_repository" "repo" {
  name                        = var.repository_name
  description                 = "E-commerce platform for 3D-printed miniatures: Next.js, NestJS, PostgreSQL, React Three Fiber"
  visibility                  = "public"
  has_issues                  = true
  has_projects                = false
  has_wiki                    = false
  allow_merge_commit          = false
  allow_rebase_merge          = false
  allow_squash_merge          = true
  squash_merge_commit_title   = "PR_TITLE"
  squash_merge_commit_message = "PR_BODY"
  delete_branch_on_merge      = true
  allow_update_branch         = true
  auto_init                   = false

  lifecycle {
    prevent_destroy = true
  }
}

# Least-privilege default token; release-please needs to open PRs.
resource "github_workflow_repository_permissions" "repo" {
  repository                       = github_repository.repo.name
  default_workflow_permissions     = "read"
  can_approve_pull_request_reviews = true
}

resource "github_repository_dependabot_security_updates" "repo" {
  repository = github_repository.repo.id
  enabled    = false # Renovate owns dependency PRs (renovate.json); alerts stay on.
}

# Branch protection for main (rulesets are free on public repositories).
resource "github_repository_ruleset" "main" {
  name        = "main"
  repository  = github_repository.repo.name
  target      = "branch"
  enforcement = "active"

  conditions {
    ref_name {
      include = ["~DEFAULT_BRANCH"]
      exclude = []
    }
  }

  rules {
    deletion                = true
    non_fast_forward        = true
    required_linear_history = true

    pull_request {
      required_approving_review_count   = var.required_approvals
      dismiss_stale_reviews_on_push     = true
      require_last_push_approval        = false
      required_review_thread_resolution = true
    }

    required_status_checks {
      strict_required_status_checks_policy = true
      dynamic "required_check" {
        for_each = var.required_checks
        content {
          context = required_check.value
        }
      }
    }
  }
}

resource "github_repository_environment" "production" {
  repository  = github_repository.repo.name
  environment = "production"
  deployment_branch_policy {
    protected_branches     = true
    custom_branch_policies = false
  }
}

resource "github_actions_variable" "deploy_enabled" {
  repository    = github_repository.repo.name
  variable_name = "DEPLOY_ENABLED"
  value         = var.deploy_enabled ? "true" : "false"
}

resource "github_actions_variable" "image_platforms" {
  repository    = github_repository.repo.name
  variable_name = "IMAGE_PLATFORMS"
  value         = var.image_platforms
}

resource "github_actions_variable" "deploy_ssh_hostname" {
  count         = var.deploy_ssh_hostname == "" ? 0 : 1
  repository    = github_repository.repo.name
  variable_name = "DEPLOY_SSH_HOSTNAME"
  value         = var.deploy_ssh_hostname
}

# Deploy secrets live in the production environment (only main can deploy). They are created
# only when provided, so a first apply works before the infrastructure exists.
resource "github_actions_environment_secret" "deploy" {
  for_each        = nonsensitive(toset([for k, v in var.deploy_secrets : k if v != ""]))
  repository      = github_repository.repo.name
  environment     = github_repository_environment.production.environment
  secret_name     = each.value
  plaintext_value = var.deploy_secrets[each.value]
}

resource "github_repository_vulnerability_alerts" "repo" {
  repository = github_repository.repo.name
  enabled    = true
}
