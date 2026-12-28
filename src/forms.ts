/** Add a form here and it appears on every job. Item ids are stored with the answers, so never reuse one. */
export const FORMS = {
  kickoff: {
    title: 'Project Kick-Off Checklist (Site Prep)',
    purpose: 'Confirm all required site setup, safety items, supplies, and documentation are in place before construction begins.',
    items: [
      ['lockbox', 'Install lockbox'],
      ['key', 'Place key in lockbox; verify code and operation'],
      ['permit', 'Post permit in front window'],
      ['sign', 'Place yard sign'],
      ['restroom', 'Verify restroom delivery and placement'],
      ['dumpster', 'Verify dumpster delivery and placement'],
      ['extinguisher', 'Deliver fire extinguisher and place in visible location'],
      ['firstaid', 'Deliver first aid kit and place in visible location'],
      ['safetybinder', 'Deliver Safety Protocol Binder and place in visible location'],
      ['jobbinder', 'Deliver Job Binder'],
      ['plans', 'Deliver project plans'],
      ['trashcan', 'Deliver trash can'],
      ['trashbags', 'Deliver one roll of trash bags'],
      ['broom', 'Deliver broom'],
      ['dustpan', 'Deliver dustpan'],
      ['shopvac', 'Deliver shop vac'],
      ['vacfilter', 'Verify shop vac is clean and has a new filter'],
      ['supplies', 'Deliver required site prep supplies per Handoff Walkthrough'],
      ['photos', 'Take pre-site-prep photos for project records'],
      ['client', 'Verify Client Checklist is complete'],
    ],
    note: 'Upon completion and signature, deliver checklist to the Project Coordinator and notify the Project Manager.',
    signers: [['apm', 'Assistant Project Manager'], ['apprentice', 'Field Apprentice']],
  },
} satisfies Record<string, { title: string; purpose: string; items: [string, string][]; note: string; signers: [string, string][] }>
export type FormKind = keyof typeof FORMS
