// Conventional Commits; scope = bounded context or package (MASTER_PROMPT <docs_env_and_git>).
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'body-max-line-length': [0],
    'footer-max-line-length': [0],
  },
};
