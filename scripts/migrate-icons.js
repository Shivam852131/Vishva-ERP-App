// scripts/migrate-icons.js — UI-011 (Phase 4.3) codemod.
// Replaces `<Ionicons name="...">` (string-name indirection through
// src/components/Ionicons.tsx) with direct lucide-react-native components in
// the 3 files that import the wrapper. Idempotent; --dry reports without writing.
const fs = require('fs');
const path = require('path');

const FRONT = path.join(__dirname, '..', 'frontend');
const DRY = process.argv.includes('--dry');

// ionicon-name (as used in these 3 files) -> lucide component
const NAME_MAP = {
  'checkmark-circle': 'CheckCircle2',
  'shield-checkmark': 'ShieldCheck',
  'information-circle': 'Info',
  'alert-circle': 'CircleAlert',
  'add-circle': 'CirclePlus',
  'document-text': 'FileText',
  card: 'CreditCard',
  flash: 'Zap',
  trash: 'Trash2',
  warning: 'TriangleAlert',
  save: 'Save',
  close: 'X',
  camera: 'Camera',
  image: 'FileImage',
  library: 'List',
  list: 'List',
};

// generic: <Ionicons name="NAME" size={N} color={C} /> -> <Component ... />
const SIMPLE = /<Ionicons name="([a-z-]+)" size=(\{[^}]+\}|"[^"]+") color=(\{[^}]+\}|"[^"]+") \/>/g;

const FILES = {
  'app/(college_admin)/payment-settings.tsx': {
    imports: 'CheckCircle2, CircleAlert, Eye, EyeOff, Info, Save, ShieldCheck, Trash2, TriangleAlert, Zap',
    specials: [
      // conditional: active-status icon
      [
        /<Ionicons name=\{config\.status === 'active' \? 'checkmark-circle' : 'alert-circle'\} size=\{24\} color=\{config\.status === 'active' \? theme\.colors\.success : theme\.colors\.warning\} \/>/,
        "{config.status === 'active' ? <CheckCircle2 size={24} color={theme.colors.success} /> : <CircleAlert size={24} color={theme.colors.warning} />}",
      ],
      // conditional: secret visibility
      [
        /<Ionicons name=\{showSecret \? 'eye-off' : 'eye'\} size=\{20\} color=\{theme\.colors\.muted\} \/>/,
        "{showSecret ? <EyeOff size={20} color={theme.colors.muted} /> : <Eye size={20} color={theme.colors.muted} />}",
      ],
    ],
  },
  'app/(college_admin)/subscription.tsx': { imports: 'CheckCircle2, CreditCard, Info, ShieldCheck', specials: [] },
  'app/(faculty)/exam-generator.tsx': {
    imports: 'Camera, CheckCircle2, CircleDot, CirclePlus, FileImage, FileText, Files, List, Pencil, Trash2, X',
    specials: [
      // EmptyBlock takes a component (capitalised prop so JSX treats it as one);
      // the self-contained TypeIcon helper is inserted right before it
      [
        /function EmptyBlock\(\{ icon, title, sub, hint \}: \{ icon: string; title: string; sub: string; hint\?: string \}\)/,
        'function TypeIcon({ type, size = 12, color }: { type: string; size?: number; color?: string }) {\n'
          + '  const Icon = type === \'mcq\' ? CircleDot : type === \'true_false\' ? CheckCircle2 : Pencil;\n'
          + '  return <Icon size={size} color={color} />;\n'
          + '}\n'
          + '\n'
          + 'function EmptyBlock({ Icon, title, sub, hint }: { Icon: React.ElementType; title: string; sub: string; hint?: string })',
      ],
      [/<Ionicons name=\{icon as any\} size=\{30\} color=\{theme\.colors\.brandPrimary\} \/>/, '<Icon size={30} color={theme.colors.brandPrimary} />'],
      [/'icon="document-text-outline"/, 'Icon={FileText}'],
      [/'icon="documents-outline"/, 'Icon={Files}'],
      // tabs array holds components; `t.icon` is a valid JSX member-expression tag
      [/icon: 'library', label: 'Question Bank'/, "icon: List, label: 'Question Bank'"],
      [/icon: 'document-text', label: 'Generate'/, "icon: FileText, label: 'Generate'"],
      [/icon: 'list', label: 'Generated'/, "icon: List, label: 'Generated'"],
      [
        /<Ionicons name=\{t\.icon as any\} size=\{18\} color=\{tab === t\.key \? theme\.colors\.brandPrimary : theme\.colors\.muted\} \/>/,
        '<t.icon size={18} color={tab === t.key ? theme.colors.brandPrimary : theme.colors.muted} />',
      ],
      // the in-component getTypeIcon (string names) is superseded by TypeIcon
      [
        /  const getTypeIcon = \(t: string\) => t === 'mcq' \? 'radio-button-on' : t === 'true_false' \? 'checkmark-circle' : 'create';\r?\n/,
        '',
      ],
      [
        /<Ionicons name=\{getTypeIcon\(q\.question_type\) as any\} size=\{12\} color=\{theme\.colors\.slate400\} \/>/,
        '<TypeIcon type={q.question_type} size={12} color={theme.colors.slate400} />',
      ],
    ],
  },
};

let total = 0;
for (const [rel, { imports, specials }] of Object.entries(FILES)) {
  const f = path.join(FRONT, rel);
  let src = fs.readFileSync(f, 'utf8');
  const before = src;

  for (const [re, to] of specials) {
    if (re.test(src)) src = src.replace(re, to);
  }
  src = src.replace(SIMPLE, (m, name, size, color) => {
    const comp = NAME_MAP[name];
    if (!comp) throw new Error(`${rel}: no mapping for icon name "${name}"`);
    return `<${comp} size=${size} color=${color} />`;
  });

  if (/from '@\/src\/components\/Ionicons'/.test(src)) {
    src = src.replace(
      /import \{ Ionicons \} from '@\/src\/components\/Ionicons';/,
      `import { ${imports} } from 'lucide-react-native';`,
    );
  } else if (!/from 'lucide-react-native'/.test(src)) {
    throw new Error(`${rel}: neither the wrapper import nor a lucide import found`);
  }
  if (/Ionicons/.test(src)) throw new Error(`${rel}: Ionicons refs remain after rewrite`);

  if (src !== before) {
    total += 1;
    console.log(`${rel}: lucide icons -> ${imports}`);
    if (!DRY) fs.writeFileSync(f, src, 'utf8');
  }
}
console.log(`${DRY ? '[dry] ' : ''}files migrated: ${total}`);
