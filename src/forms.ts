type Field = [id: string, label: string, type?: 'date']
export type Item = [id: string, label: string, extra?: { note?: string; bullets?: string[]; fields?: Field[] }]
export type FormDef = {
  title: string; nameLabel: string; dateLabel: string; purpose?: string; fields?: Field[]
  sections: { title?: string; items: Item[] }[]
  notesLabel?: string; note?: string; signers: [slot: string, role: string][]
}

/** Add a form here and it appears on every job. Item and field ids are stored with the answers, so never reuse one. */
export const FORMS = {
  handoff: {
    title: 'Project Manager Handoff Checklist',
    nameLabel: 'Project Manager',
    dateLabel: 'Handoff date',
    fields: [['start', 'Anticipated start date', 'date'], ['end', 'Anticipated end date', 'date'], ['duration', 'Project duration']],
    sections: [
      { title: 'Client Communication & Expectations', items: [
        ['card', 'Provide business card and primary contact information to client'],
        ['communication', 'Establish preferred weekly communication methods', { fields: [['communication', 'Preferred method']] }],
        ['hours', 'Discuss standard working hours and anticipated crew schedule'],
        ['noise', 'Discuss potential noise-heavy or disruptive phases of construction'],
        ['changeorders', 'Review change order process and approval expectations'],
        ['scheduling', 'Discuss anticipated start date, project duration, and general scheduling expectations'],
        ['upcoming', 'Review upcoming work anticipated within the next 2–3 weeks'],
        ['clientmaterials', 'Confirm due dates and responsibility for delays/damage for client-provided materials'],
      ] },
      { title: 'Site Access & Property Logistics', items: [
        ['access', 'Confirm lockbox location and ensure client understands access/code procedures', { note: 'Job sites with alarm/security systems, confirm whether a temporary code will be provided' }],
        ['staging', 'Identify designated working areas and material staging locations'],
        ['parking', 'Confirm delivery access and subcontractor parking locations'],
        ['placement', 'Confirm placement locations for:', { fields: [['dumpster', 'Dumpster'], ['toilet', 'Portable toilet'], ['storage', 'Storage pod/trailer (if applicable)']] }],
        ['hoa', 'Verify HOA or neighborhood restrictions that may impact construction activities:', { bullets: ['Dumpster placement', 'Parking limitations', 'Working hours/noise restrictions', 'Portable toilet visibility', 'Signage requirements'] }],
        ['occupants', 'Determine who will occupy the home during construction:', { fields: [['adults', 'Adults'], ['children', 'Children'], ['pets', 'Pets']] }],
        ['offlimits', 'Discuss any areas of the home that should remain off-limits to crews'],
      ] },
      { title: 'Existing Conditions & Utilities', items: [
        ['utilities', 'Identify and document locations of:', { fields: [['water', 'Main water shut off'], ['electrical', 'Electrical panel'], ['gas', 'Main gas shut off'], ['internet', 'Internet/router equipment (if applicable)']] }],
        ['filter', 'Verify furnace filter size(s) or take a photo', { fields: [['filtersize', 'Filter size(s)']] }],
        ['conditions', 'Note any existing conditions or areas of concern prior to construction'],
        ['belongings', 'Take note of furniture, valuables, or homeowner belongings requiring relocation/protection'],
      ] },
      { title: 'Project Review & Documentation', items: [
        ['scope', 'Review final scope of work and project specifications with client'],
        ['selections', 'Confirm selections/materials expected onsite prior to construction'],
        ['permit', 'Verify permit status and any anticipated inspection requirements'],
        ['photos', 'Confirm project photos/documentation have been completed'],
        ['cleanliness', 'Discuss cleanliness expectations and daily jobsite procedures'],
        ['emergency', 'Confirm emergency contact information for homeowner'],
      ] },
    ],
    notesLabel: 'Project Manager Notes',
    signers: [['pm', 'Project Manager']],
  },
  kickoff: {
    title: 'Project Kick-Off Checklist (Site Prep)',
    nameLabel: 'Name',
    dateLabel: 'Date',
    purpose: 'Confirm all required site setup, safety items, supplies, and documentation are in place before construction begins.',
    sections: [{ items: [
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
    ] }],
    note: 'Upon completion and signature, deliver checklist to the Project Coordinator and notify the Project Manager.',
    signers: [['apm', 'Assistant Project Manager'], ['apprentice', 'Field Apprentice']],
  },
} satisfies Record<string, FormDef>
export type FormKind = keyof typeof FORMS
export const formDef = (kind: FormKind): FormDef => FORMS[kind]
