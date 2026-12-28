import { describe, expect, it } from 'vitest';
import { ApiError, type Note } from './api';
import { NoteEditor } from './noteEditor';

/** Stands in for the server, with the same rules about versions. */
function openOnDisk() {
  const disk = new Map<string, Note>();
  let version = 0;
  const write = (name: string, description: string, text: string) => {
    const note = { name, description, text, revision: `r${++version}` };
    disk.set(name, note);
    return note;
  };
  const check = (name: string, revision: string) => {
    if (!disk.has(name)) throw new ApiError('not found', 404);
    if (disk.get(name)?.revision !== revision) throw new ApiError('it changed', 409);
  };
  const api = {
    read: async (name: string) => {
      if (!disk.has(name)) throw new ApiError('not found', 404);
      return disk.get(name)!;
    },
    create: async (note: { name: string; description: string; text: string }) => {
      if (disk.has(note.name)) throw new ApiError('Choose another.', 400);
      return write(note.name.trim(), note.description, note.text);
    },
    save: async (name: string, note: { description: string; text: string }, revision: string) => {
      check(name, revision);
      return write(name, note.description, note.text);
    },
    delete: async (name: string, revision: string) => {
      check(name, revision);
      disk.delete(name);
    }
  };
  return { disk, write, editor: new NoteEditor(api, '## Goals\n') };
}

async function openSam() {
  const opened = openOnDisk();
  opened.write('Sam', 'Nurse', 'Old');
  await opened.editor.open('Sam');
  return opened;
}

describe('writing a note', () => {
  it('creates it once, then edits it', async () => {
    const { disk, editor } = openOnDisk();
    expect([editor.isNew, editor.isDirty, editor.text]).toEqual([true, false, '## Goals\n']);
    editor.name = ' Sam ';
    editor.description = 'Nurse';
    expect(editor.isDirty).toBe(true);
    // A second click mustn't create another.
    expect(await Promise.all([editor.save(), editor.save()])).toEqual([true, false]);
    expect([editor.name, editor.isNew, editor.isDirty]).toEqual(['Sam', false, false]);

    editor.text = 'New';
    expect(await editor.save()).toBe(true);
    expect([...disk.values()]).toEqual([
      { name: 'Sam', description: 'Nurse', text: 'New', revision: 'r2' }
    ]);
  });

  it('keeps a refused note on the page', async () => {
    const { write, editor } = openOnDisk();
    write('Sam', 'Nurse', 'Old');
    editor.name = 'Sam';
    expect(await editor.save()).toBe(false);
    expect(editor.error).toBe('Choose another.');
    expect([editor.isNew, editor.isDirty, editor.conflict]).toEqual([true, true, null]);
  });

  it('notices what was typed during a save', async () => {
    const { editor } = await openSam();
    editor.text = 'New';
    const saving = editor.save();
    editor.text = 'Newer';
    await saving;
    expect(editor.text).toBe('Newer');
    expect(editor.isDirty).toBe(true);
  });
});

describe('a note that changed on disk', () => {
  it('is replaced only after the user chooses to', async () => {
    const { disk, write, editor } = await openSam();
    editor.text = 'Mine';
    write('Sam', 'Nurse', 'Theirs');
    for (let i = 0; i < 2; i++) {
      expect(await editor.save()).toBe(false);
      expect([disk.get('Sam')?.text, editor.text]).toEqual(['Theirs', 'Mine']);
    }
    editor.keepLocalEdits();
    expect(await editor.save()).toBe(true);
    expect(disk.get('Sam')?.text).toBe('Mine');
  });

  it('can be loaded instead', async () => {
    const { write, editor } = await openSam();
    editor.text = 'Mine';
    write('Sam', 'Doctor', 'Theirs');
    await editor.save();
    editor.reloadFromDisk();
    expect([editor.description, editor.text, editor.isDirty]).toEqual(['Doctor', 'Theirs', false]);
  });

  it('is added back only if the user keeps their edits', async () => {
    const { disk, editor } = await openSam();
    editor.text = 'Mine';
    disk.delete('Sam');
    await editor.save();
    expect(editor.conflict).toEqual({ current: null });
    expect(disk.size).toBe(0);
    editor.keepLocalEdits();
    expect(editor.isDirty).toBe(true);
    expect(await editor.save()).toBe(true);
    expect(disk.get('Sam')?.text).toBe('Mine');
  });

  it('is deleted only in the version the user saw', async () => {
    const { disk, write, editor } = await openSam();
    write('Sam', 'Nurse', 'Theirs');
    expect(await editor.delete()).toBe(false);
    expect(disk.has('Sam')).toBe(true);
    // The page still shows the old text, so it can be saved over the new one.
    editor.keepLocalEdits();
    expect(editor.isDirty).toBe(true);
    editor.reloadFromDisk();
    expect(await editor.delete()).toBe(true);
    expect(disk.size).toBe(0);
  });

  it('may already be deleted', async () => {
    const { disk, editor } = await openSam();
    disk.delete('Sam');
    expect(await editor.delete()).toBe(true);
  });
});
