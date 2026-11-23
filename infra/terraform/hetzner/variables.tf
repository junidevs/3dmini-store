variable "server_type" {
  description = "Hetzner server type: 4 vCPU / 8 GB target (ADR-0004), e.g. cx33 (x86) or cax21 (Arm). Check price/stock first."
  type        = string
  default     = "cx33"
}

variable "location" {
  description = "fsn1 / nbg1 (Germany) or hel1 (Finland)."
  type        = string
  default     = "fsn1"
}

variable "owner_ssh_public_key" {
  description = "Owner's SSH public key (break-glass and maintenance)."
  type        = string
}

variable "deploy_ssh_public_key" {
  description = "Public key of the GitHub Actions deploy key (private part is the DEPLOY_SSH_PRIVATE_KEY secret)."
  type        = string
}

variable "ssh_allowlist" {
  description = "Source CIDRs allowed to reach port 22 directly. Empty = no public SSH (recommended)."
  type        = list(string)
  default     = []
}
