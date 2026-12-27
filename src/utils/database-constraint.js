function extractDuplicateConstraint(error) {
  const message = String(error?.sqlMessage || error?.message || '');
  const match = message.match(/for key\s+['"`]([^'"`]+)['"`]/i);
  if (!match) return null;
  return match[1].split('.').at(-1) || null;
}

module.exports = { extractDuplicateConstraint };
