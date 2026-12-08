export function extractVariables(text) {
  if (!text || typeof text !== 'string') return [];
  const variables = [];
  for (const match of text.matchAll(/\{\{([^}]+)\}\}/g)) {
    const name = match[1].trim();
    if (name && !variables.includes(name)) variables.push(name);
  }
  return variables;
}

export function replaceVariables(text, variables = {}) {
  if (!text || typeof text !== 'string') return text;
  return text.replace(/\{\{([^}]+)\}\}/g, (match, name) => {
    const key = name.trim();
    return variables[key] !== undefined ? variables[key] : match;
  });
}

const TYPE_RULES = [
  ['textarea', ['content', 'description', 'text', 'paragraph', 'story', 'article', 'prompt', 'input']],
  ['number', ['number', 'count', 'age', 'year', 'quantity', 'amount']],
  ['email', ['email', 'mail']],
  ['url', ['url', 'link', 'website', 'site']],
];

export function getVariableType(variableName) {
  if (!variableName) return 'text';
  const lower = variableName.toLowerCase();
  return TYPE_RULES.find(([, keys]) => keys.some((k) => lower.includes(k)))?.[0] || 'text';
}

export function getVariableDisplayName(variableName) {
  if (!variableName) return '';
  return variableName.replace(/[_-]/g, ' ').split(' ').map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
}

export function getVariablePlaceholder(variableName) {
  if (!variableName) return '';
  const lower = variableName.toLowerCase();
  const label = getVariableDisplayName(variableName).toLowerCase();
  if (lower.includes('email')) return 'user@example.com';
  if (lower.includes('url') || lower.includes('link')) return 'https://example.com';
  if (lower.includes('age')) return 'Enter age...';
  if (lower.includes('content') || lower.includes('text')) return `Enter ${label} here...`;
  if (lower.includes('description')) return `Describe ${label}...`;
  return `Enter ${label}...`;
}

export function analyzePromptVariables(content) {
  const variables = extractVariables(content);
  return {
    hasVariables: variables.length > 0,
    variableCount: variables.length,
    variables: variables.map((name) => ({
      name,
      displayName: getVariableDisplayName(name),
      type: getVariableType(name),
      placeholder: getVariablePlaceholder(name),
      required: true,
      defaultValue: '',
    })),
  };
}

const EXAMPLE_RULES = [
  [['name'], 'John Doe'], [['email'], 'john@example.com'], [['age'], '25'],
  [['company'], 'Acme Corp'], [['product'], 'Amazing Product'], [['topic', 'subject'], 'Artificial Intelligence'],
  [['language'], 'English'], [['content', 'text'], 'This is sample content for demonstration purposes.'],
];

export function generateVariableExamples(variables) {
  return Object.fromEntries(variables.map((name) => {
    const lower = name.toLowerCase();
    const hit = EXAMPLE_RULES.find(([keys]) => keys.some((k) => lower.includes(k)));
    return [name, hit ? hit[1] : `Sample ${getVariableDisplayName(name)}`];
  }));
}

const promptVariables = {
  extractVariables, replaceVariables, getVariableType, getVariableDisplayName,
  getVariablePlaceholder, analyzePromptVariables, generateVariableExamples,
};
export default promptVariables;
