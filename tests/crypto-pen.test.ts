import { describe, expect, it } from 'vitest';
import { decryptVault, encryptVault } from '../app/lib/crypto-pen';

const vault = { notes: [{ id: 'n_1', title: 'Été 🗝️', content: 'secret' }], images: [], files: [] };

describe('crypto-pen', () => {
  it('restitue les données avec le bon mot de passe', async () => {
    const box = await encryptVault('motdepasse', vault);
    expect(await decryptVault('motdepasse', box)).toEqual(vault);
  });

  it('survit à une sérialisation JSON, comme dans un fichier .pen.json', async () => {
    const box = JSON.parse(JSON.stringify(await encryptVault('pw', vault)));
    expect(await decryptVault('pw', box)).toEqual(vault);
  });

  it('décrit le format et ne laisse pas fuiter le contenu', async () => {
    const box = await encryptVault('pw', vault);
    expect(box).toMatchObject({
      format: 'pen',
      version: 1,
      kdf: { name: 'PBKDF2', hash: 'SHA-256' },
      cipher: { name: 'AES-GCM' },
      meta: { notes: 1 },
    });
    expect(atob(box.ct_b64)).not.toContain('secret');
  });

  it('refuse un mauvais mot de passe', async () => {
    const box = await encryptVault('bon', vault);
    await expect(decryptVault('mauvais', box)).rejects.toThrow();
  });

  it('détecte un contenu altéré', async () => {
    const box = await encryptVault('pw', vault);
    const first = box.ct_b64[0] === 'A' ? 'B' : 'A';
    await expect(
      decryptVault('pw', { ...box, ct_b64: first + box.ct_b64.slice(1) })
    ).rejects.toThrow();
  });

  it('utilise un sel et un IV neufs à chaque export', async () => {
    const [a, b] = await Promise.all([encryptVault('pw', vault), encryptVault('pw', vault)]);
    expect(a.kdf.salt_b64).not.toBe(b.kdf.salt_b64);
    expect(a.cipher.iv_b64).not.toBe(b.cipher.iv_b64);
  });

  it('gère un contenu plus grand que le bloc base64 de 32 Kio', async () => {
    const big = { notes: [{ content: 'é'.repeat(100_000) }] };
    expect(await decryptVault('pw', await encryptVault('pw', big))).toEqual(big);
  });

  it('lit les fichiers des versions précédentes (150 000 itérations)', async () => {
    const old = {
      format: 'pen', version: 1,
      kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: 150000, salt_b64: 'RJ4o+S4Lgny3c4l4HNnqqA==' },
      cipher: { name: 'AES-GCM', iv_b64: 'eDe6QPptnqhWFZJT' },
      ct_b64: 'sjJuZVVLMPmD/nONb7rKo4GToTPHzthbBSfDfl74YJF1ddXWKETDbQ==',
    } as const;
    expect(await decryptVault('ancien', old)).toEqual({ notes: [{ id: 'n_1' }] });
  });

  it('refuse un nombre d’itérations démesuré', async () => {
    const box = await encryptVault('pw', vault);
    await expect(
      decryptVault('pw', { ...box, kdf: { ...box.kdf, iterations: 1e12 } })
    ).rejects.toThrow('invalide');
  });

  it("dérive la clé avec le nombre d'itérations du conteneur", async () => {
    const box = await encryptVault('pw', vault);
    await expect(
      decryptVault('pw', { ...box, kdf: { ...box.kdf, iterations: box.kdf.iterations + 1 } })
    ).rejects.toThrow();
  });
});
