// Lecteur XML minimal pour GPX et KML : pas de DTD ni d'entités personnalisées (rien n'est développé ni téléchargé), profondeur et taille bornées.

export interface XmlNode {
  // Nom local, sans préfixe d'espace de noms (« gx:coord » devient « coord »).
  name: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

export class XmlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'XmlError';
  }
}

const MAX_DEPTH = 64;
const MAX_NODES = 2_000_000;
const MAX_TAG_CHARS = 20_000;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decode(text: string): string {
  if (!text.includes('&')) return text;
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (whole, body: string) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' ? Number.parseInt(body.slice(2), 16) : Number.parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    }
    return ENTITIES[body] ?? whole;
  });
}

// Fin d'une balise en tenant compte des guillemets des attributs.
function tagEnd(source: string, from: number): number {
  let quote = '';
  for (let i = from; i < source.length; i++) {
    const c = source[i];
    if (quote) {
      if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '>') return i;
  }
  throw new XmlError('Fichier XML incomplet.');
}

const localName = (qualified: string): string => qualified.slice(qualified.indexOf(':') + 1);

function attributes(body: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const match of body.matchAll(/([^\s=/]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    attrs[localName(match[1])] = decode(match[2] ?? match[3] ?? '');
  }
  return attrs;
}

export function parseXml(source: string): XmlNode {
  const root: XmlNode = { name: '#root', attrs: {}, children: [], text: '' };
  const stack: XmlNode[] = [root];
  let nodes = 0;
  let i = 0;

  while (i < source.length) {
    const lt = source.indexOf('<', i);
    const top = stack[stack.length - 1];
    if (lt === -1) {
      top.text += decode(source.slice(i));
      break;
    }
    if (lt > i) top.text += decode(source.slice(i, lt));

    if (source.startsWith('<!--', lt)) {
      const end = source.indexOf('-->', lt + 4);
      if (end < 0) throw new XmlError('Commentaire XML non terminé.');
      i = end + 3;
    } else if (source.startsWith('<![CDATA[', lt)) {
      const end = source.indexOf(']]>', lt + 9);
      if (end < 0) throw new XmlError('Section CDATA non terminée.');
      top.text += source.slice(lt + 9, end);
      i = end + 3;
    } else if (source.startsWith('<?', lt)) {
      const end = source.indexOf('?>', lt + 2);
      if (end < 0) throw new XmlError('Instruction XML non terminée.');
      i = end + 2;
    } else if (source.startsWith('<!', lt)) {
      // DOCTYPE : ignoré tel quel, ses déclarations ne sont jamais interprétées.
      let depth = 0;
      let j = lt + 2;
      while (j < source.length && !(source[j] === '>' && depth <= 0)) {
        if (source[j] === '[') depth++;
        else if (source[j] === ']') depth--;
        j++;
      }
      i = j + 1;
    } else {
      const gt = tagEnd(source, lt + 1);
      // Une balise démesurée (attributs) ne sert qu'à ralentir la lecture : rejetée.
      if (gt - lt > MAX_TAG_CHARS) throw new XmlError('Balise XML trop longue.');
      const inner = source.slice(lt + 1, gt);
      if (inner.startsWith('/')) {
        if (stack.length === 1) throw new XmlError('Balise fermante inattendue.');
        if (localName(inner.slice(1).trim()) !== top.name) throw new XmlError(`Balise « ${top.name} » mal fermée.`);
        stack.pop();
      } else {
        const selfClosing = inner.endsWith('/');
        const body = selfClosing ? inner.slice(0, -1) : inner;
        const nameMatch = /^[^\s/>]+/.exec(body);
        if (!nameMatch) throw new XmlError('Balise sans nom.');
        const node: XmlNode = { name: localName(nameMatch[0]), attrs: attributes(body.slice(nameMatch[0].length)), children: [], text: '' };
        if (++nodes > MAX_NODES) throw new XmlError('Fichier trop volumineux.');
        top.children.push(node);
        if (!selfClosing) {
          if (stack.length > MAX_DEPTH) throw new XmlError('Fichier XML trop imbriqué.');
          stack.push(node);
        }
      }
      i = gt + 1;
    }
  }

  if (stack.length !== 1) throw new XmlError('Fichier XML incomplet.');
  const element = root.children[0];
  if (!element) throw new XmlError('Fichier XML vide.');
  return element;
}

export const child = (node: XmlNode, name: string): XmlNode | undefined => node.children.find((c) => c.name === name);
export const childrenNamed = (node: XmlNode, name: string): XmlNode[] => node.children.filter((c) => c.name === name);
export const textOf = (node: XmlNode | undefined): string => node?.text.trim() ?? '';

// Tous les descendants portant ce nom (parcours en profondeur, sans récursion de pile pour les fichiers volumineux).
export function descendants(node: XmlNode, name: string): XmlNode[] {
  const found: XmlNode[] = [];
  const todo: XmlNode[] = [node];
  while (todo.length > 0) {
    const current = todo.pop()!;
    for (let k = current.children.length - 1; k >= 0; k--) todo.push(current.children[k]);
    if (current !== node && current.name === name) found.push(current);
  }
  return found;
}
