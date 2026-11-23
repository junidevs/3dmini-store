variable "account_id" {
  description = "Cloudflare account ID (dashboard -> account home -> Account ID)."
  type        = string
}

variable "domain" {
  description = "Apex domain of the shop ([TBD] - ADR-0001 #2). Storefront on the apex, admin on admin.<apex>."
  type        = string
}

variable "staff_emails" {
  description = "Emails allowed through Cloudflare Access to admin.<apex> and ssh.<apex>."
  type        = list(string)
}

variable "rate_limit_requests_per_10s" {
  description = "Requests per IP per 10 s on checkout/auth/reservation paths before blocking (10 s)."
  type        = number
  default     = 20
}
