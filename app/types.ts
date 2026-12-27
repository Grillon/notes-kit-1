export type Stage = 'todo' | 'doing' | 'waiting' | 'done';
export type Priority = 'low' | 'normal' | 'high';

export interface Note {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  tags?: string[];
  // Rangement. Champs facultatifs, sans index : la base reste lisible par les
  // versions précédentes. Les modifier ne change pas updatedAt.
  folder?: string;
  pinned?: boolean;
  deletedAt?: string; // présent : la note est à la corbeille
  // Kanban : une note qui a une étape est une carte. null : retirée du tableau,
  // ce qu'un export doit transmettre. Les modifier change updatedAt.
  stage?: Stage | null;
  priority?: Priority;
  // Planning annuel : « 2027-T1 ». null : retirée du planning. Compte comme une
  // modification, comme l'étape.
  plan?: string | null;
  // Versions (updatedAt) déjà sorties de ce coffre ou entrées dedans. Une copie
  // importée qui connaît la version locale en descend : pas de conflit.
  shared?: string[];
  // Titre d'avant un renommage dont les liens [[Titre]] restent à corriger.
  renamedFrom?: string;
}

export interface ImageData {
  id?: number;
  noteId: string;
  name: string;
  data: Blob;
  createdAt: string;
}

export type FileData = {
  id?: number;
  noteId: string;
  name: string;
  data: Blob;
  type: string;
  createdAt: string;
};
