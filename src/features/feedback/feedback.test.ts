import { describe, expect, it } from 'vitest';
import {
  channelFor,
  cleanContact,
  cleanMessage,
  formatSuggestion,
  hostOf,
  isEmail,
  mailtoUrl,
  MESSAGE_MAX,
  payloadOf,
  subjectOf,
  validateMessage,
  type Suggestion,
  type TechInfo,
} from './feedback';

const tech: TechInfo = { app: '1.2.3', browser: 'Chrome', screen: '412×915 @2.6', language: 'fr-CH', online: true, installed: false };
const base: Suggestion = {
  id: 'a',
  kind: 'idea',
  message: 'Ajouter un mode paysage\n\nPour la moto.',
  contact: 'moi@example.ch',
  withTech: true,
  createdAt: 1_700_000_000_000,
  sentAt: null,
};

describe('texte de la suggestion', () => {
  it('nettoie les espaces, les sauts de ligne et la longueur', () => {
    expect(cleanMessage('  bonjour \r\n\r\n\r\n\r\nmonde  ')).toBe('bonjour\n\nmonde');
    expect(cleanMessage('x'.repeat(MESSAGE_MAX + 50))).toHaveLength(MESSAGE_MAX);
    expect(cleanContact('  a   b  ')).toBe('a b');
  });

  it('refuse un message trop court, même rempli d’espaces', () => {
    expect(validateMessage('court')).not.toBeNull();
    expect(validateMessage('          a          ')).not.toBeNull();
    expect(validateMessage('Une vraie suggestion')).toBeNull();
  });

  it('reconnaît une adresse e-mail', () => {
    expect(isEmail('moi@example.ch')).toBe(true);
    expect(isEmail(' moi@example.ch ')).toBe(true);
    expect(isEmail('moi@example')).toBe(false);
    expect(isEmail('pas un mail')).toBe(false);
    expect(isEmail('')).toBe(false);
  });
});

describe('mise en forme', () => {
  it('rend le message, le contact et, si demandé, les informations techniques', () => {
    const text = formatSuggestion(base, tech);
    expect(text).toContain('Type : Idée');
    expect(text).toContain('Ajouter un mode paysage');
    expect(text).toContain('Contact : moi@example.ch');
    expect(text).toContain('Version : 1.2.3');
    expect(text).toContain('Connexion : en ligne');
  });

  it('n’ajoute ni informations techniques ni contact quand ils sont absents', () => {
    const text = formatSuggestion({ ...base, withTech: false, contact: '' }, tech);
    expect(text).not.toContain('Version');
    expect(text).not.toContain('Contact');
    expect(formatSuggestion(base, null)).not.toContain('Version');
  });

  it('titre l’objet avec le type et la première ligne, abrégée', () => {
    expect(subjectOf(base)).toBe('[Groad · Idée] Ajouter un mode paysage');
    const long = subjectOf({ kind: 'problem', message: 'a'.repeat(100) });
    expect(long.startsWith('[Groad · Problème] ')).toBe(true);
    expect(long.endsWith('…')).toBe(true);
    expect(long.length).toBeLessThan(90);
  });

  it('compose un lien mailto encodé et borné', () => {
    const url = mailtoUrl('boite@example.ch', base, tech);
    expect(url.startsWith('mailto:boite@example.ch?subject=')).toBe(true);
    expect(decodeURIComponent(url.split('&body=')[1])).toContain('Ajouter un mode paysage');
    expect(url).not.toContain(' ');
    const huge = mailtoUrl('boite@example.ch', { ...base, message: 'x'.repeat(MESSAGE_MAX) }, tech);
    expect(decodeURIComponent(huge.split('&body=')[1]).length).toBeLessThanOrEqual(1500);
  });
});

describe('envoi', () => {
  it('ne joint les informations techniques que si l’utilisateur les a cochées', () => {
    expect(payloadOf(base, tech)).toEqual({
      kind: 'idea',
      message: 'Ajouter un mode paysage\n\nPour la moto.',
      contact: 'moi@example.ch',
      createdAt: 1_700_000_000_000,
      app: tech,
    });
    expect(payloadOf({ ...base, withTech: false, contact: '' }, tech)).toMatchObject({ contact: null, app: null });
  });

  it('choisit le canal : service HTTPS, e-mail, ou copie locale', () => {
    expect(channelFor('https://exemple.ch/api/feedback', 'a@b.ch')).toBe('post');
    expect(channelFor('http://localhost:8787/feedback', '')).toBe('post');
    expect(channelFor('http://exemple.ch/feedback', 'a@b.ch')).toBe('mail');
    expect(channelFor('', 'a@b.ch')).toBe('mail');
    expect(channelFor('', 'pas-un-mail')).toBe('local');
    expect(channelFor('', '')).toBe('local');
  });

  it('nomme l’hôte du service', () => {
    expect(hostOf('https://exemple.ch/api/feedback')).toBe('exemple.ch');
    expect(hostOf('n’importe quoi')).toBe('n’importe quoi');
  });
});
