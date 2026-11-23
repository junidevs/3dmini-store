variable "github_owner" {
  description = "GitHub organization that owns the repository (3dmini-store - ADR-0024)."
  default     = "3dmini-store"
  type        = string
}

variable "repository_name" {
  description = "Repository name (codename)."
  type        = string
  default     = "3dmini-store"
}

variable "required_approvals" {
  description = "Approving reviews required on PRs. 0 while one developer works alone; raise to 1 with a second developer."
  type        = number
  default     = 0
}

variable "required_checks" {
  description = "Status checks (job names from .github/workflows) that must pass before merging."
  type        = list(string)
  default = [
    "Verify",
    "Docker stack smoke test",
    "Secrets (gitleaks)",
    "Dependencies (osv-scanner)",
    "SAST (Semgrep)",
  ]
}

variable "deploy_enabled" {
  description = "Enables .github/workflows/deploy.yml. Keep false until the VPS, tunnel and secrets exist."
  type        = bool
  default     = false
}

variable "image_platforms" {
  description = "Image platforms built on main; add linux/arm64 for an Arm VPS (Hetzner CAX)."
  type        = string
  default     = "linux/amd64"
}

variable "deploy_ssh_hostname" {
  description = "SSH hostname behind Cloudflare Access (output ssh_hostname of the cloudflare stack)."
  type        = string
  default     = ""
}

variable "deploy_secrets" {
  description = "Production environment secrets for the deploy workflow; empty values are skipped."
  type        = map(string)
  sensitive   = true
  default = {
    DEPLOY_SSH_PRIVATE_KEY  = ""
    DEPLOY_SSH_KNOWN_HOSTS  = ""
    CF_ACCESS_CLIENT_ID     = ""
    CF_ACCESS_CLIENT_SECRET = ""
  }
}
