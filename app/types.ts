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
