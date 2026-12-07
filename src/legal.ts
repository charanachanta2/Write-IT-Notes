/** Bump this when the texts change in a way people should accept again. */
export const LEGAL_VERSION = '2026-12-06';

/** Shown at the end of both documents when set. */
export const LEGAL_CONTACT = '';

export interface LegalSection {
  heading: string;
  body: string[];
}

export const PRIVACY_POLICY: LegalSection[] = [
  {
    heading: 'The short version',
    body: [
      'Write It is a local-first writing app. Your documents are stored on your own computer, in the folder you choose. Write It has no servers of its own, no advertising, and no analytics, tracking or crash reporting. We never see what you write.',
    ],
  },
  {
    heading: 'What Write It stores, and where',
    body: [
      'Documents, drafts, folders, version history, pictures you add, and your settings are stored in a file called write_it.db inside the save folder you pick when you first open the app. You can open that folder at any time from Settings.',
      'If you sign in to LocalGPT, the sign-in token is stored in the app’s data folder, encrypted with your operating system’s secure storage when it is available. Your password is sent to LocalGPT to sign in and is never stored by Write It.',
      'If you connect Claude, a random key is stored in the app’s data folder (claude-mcp/key). A small registry file at ~/.ekyra/ecosystem.json lets the EKYRA apps (Write It, LocalGPT, RYN IDE) find each other on your computer. It holds app addresses and a display name, not your documents.',
    ],
  },
  {
    heading: 'When anything leaves your computer',
    body: [
      'LocalGPT (optional). If you sign in and use the AI writing tools, the text you selected or the open document, plus your instruction, is sent to the LocalGPT address set in the LocalGPT panel. By default that is a program on this same computer (127.0.0.1). If you point it at another machine, your text goes to that machine.',
      'Claude (optional). If you choose “Add to Claude”, Claude Desktop or Claude Code can read and edit your documents through a connection that only works on this computer and only while Write It is open. Whatever Claude reads is handled under Anthropic’s own terms and privacy policy, which Write It does not control. You can remove the connection from Write It at any time.',
      'Exports and anything you copy out of the app are under your control. Write It does not upload them anywhere.',
    ],
  },
  {
    heading: 'How the local connection is protected',
    body: [
      'The connection used by Claude, LocalGPT and RYN IDE listens only on 127.0.0.1, refuses requests coming from web pages, and requires either the Claude key or a valid LocalGPT sign-in for the same account.',
    ],
  },
  {
    heading: 'What we do not do',
    body: ['We do not sell, share or rent your data. We do not build a profile of you. We do not use your writing to train any model.'],
  },
  {
    heading: 'Keeping, deleting and backing up',
    body: [
      'Deleting a document in Write It also deletes its version history. Deleting a folder either keeps its documents or deletes them, as you choose. Removing the Claude connection removes only Write It’s entry from Claude’s config file. Uninstalling the app does not delete your save folder; delete write_it.db yourself to remove everything.',
      'Because your data lives only on your computer, you are responsible for backing it up. If the file is lost, it cannot be recovered by anyone else.',
    ],
  },
  {
    heading: 'Changes to this policy',
    body: ['If this policy changes in a way that matters, Write It will show it again and ask you to accept it before you continue.'],
  },
];

export const TERMS: LegalSection[] = [
  {
    heading: 'Agreeing to these terms',
    body: ['By using Write It you agree to these terms and to the Privacy Policy. If you do not agree, please do not use the app.'],
  },
  {
    heading: 'The software',
    body: [
      'Write It is free software, licensed under the GNU General Public License version 3 or later. These terms do not take away any right that licence gives you, including the right to read, change and share the source code under its conditions.',
    ],
  },
  {
    heading: 'Your content',
    body: [
      'Everything you write, import or add is yours. Write It claims no rights over it and does not receive a copy. You are responsible for what you write and for having the right to use any pictures or files you add.',
    ],
  },
  {
    heading: 'AI and connected tools',
    body: [
      'Text produced by LocalGPT, Claude or any other connected tool can be wrong, incomplete or unsuitable. Review it before you rely on it. Changes made through a connected tool are saved with a restore point in Version history, and deleting through a connected tool needs an explicit confirmation, but you stay responsible for what you keep.',
    ],
  },
  {
    heading: 'Backups and data loss',
    body: ['Your documents are stored locally. Keep your own backups. Write It is not a backup service.'],
  },
  {
    heading: 'Acceptable use',
    body: ['Do not use Write It to break the law or to harm others, and do not try to use its local connection to reach data that is not yours.'],
  },
  {
    heading: 'No warranty',
    body: [
      'Write It is provided “as is”, without warranty of any kind, express or implied, including fitness for a particular purpose. Bugs can happen.',
    ],
  },
  {
    heading: 'Limit of liability',
    body: [
      'To the fullest extent the law allows, the developer is not liable for lost data, lost profits or any indirect or consequential damages that come from using, or being unable to use, Write It.',
    ],
  },
  {
    heading: 'Changes',
    body: ['These terms can change with new versions of the app. When they do, Write It will ask you to accept them again.'],
  },
];
