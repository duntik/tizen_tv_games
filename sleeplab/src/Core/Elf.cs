// Read-only ELF reader: the dynamic symbol table (.dynsym + its string table) of a shared library, and the
// printable strings in the file. Nothing is loaded or executed. ELF32/ELF64, little endian.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

namespace SleepLab
{
    public class ElfSymbol
    {
        public string Name;
        public bool IsFunction, IsDefined;
        public ulong Value, Size;
        public override string ToString() => Name + (IsFunction ? "()" : "") + (IsDefined ? "" : " [import]");
    }

    public static class Elf
    {
        public static bool IsElf(byte[] b) => b != null && b.Length > 52 && b[0] == 0x7f && b[1] == (byte)'E' && b[2] == (byte)'L' && b[3] == (byte)'F';

        /// <summary>Dynamic symbols of the file, or an empty list (and the reason) if it cannot be read.</summary>
        public static List<ElfSymbol> DynamicSymbols(byte[] b, out string error)
        {
            error = null;
            var list = new List<ElfSymbol>();
            try
            {
                if (!IsElf(b)) { error = "not ELF"; return list; }
                bool is64 = b[4] == 2;
                if (b[5] != 1) { error = "big endian"; return list; }
                ulong shoff = is64 ? U64(b, 0x28) : U32(b, 0x20);
                int shentsize = U16(b, is64 ? 0x3A : 0x2E);
                int shnum = U16(b, is64 ? 0x3C : 0x30);
                if (shoff == 0 || shnum == 0 || shentsize == 0) { error = "no section headers"; return list; }
                // section headers: type, link, offset, size, entsize
                var secs = new List<(uint type, uint link, ulong off, ulong size, ulong entsize)>();
                for (int i = 0; i < shnum; i++)
                {
                    long h = (long)shoff + (long)i * shentsize;
                    if (h + shentsize > b.Length) break;
                    uint type = U32(b, (int)h + 4);
                    if (is64) secs.Add((type, U32(b, (int)h + 40), U64(b, (int)h + 24), U64(b, (int)h + 32), U64(b, (int)h + 56)));
                    else secs.Add((type, U32(b, (int)h + 24), U32(b, (int)h + 16), U32(b, (int)h + 20), U32(b, (int)h + 36)));
                }
                const uint SHT_DYNSYM = 11;
                foreach (var s in secs)
                {
                    if (s.type != SHT_DYNSYM) continue;
                    if (s.link >= secs.Count) continue;
                    var str = secs[(int)s.link];
                    ulong ent = s.entsize != 0 ? s.entsize : (ulong)(is64 ? 24 : 16);
                    ulong n = s.size / ent;
                    for (ulong i = 1; i < n; i++)
                    {
                        long e = (long)(s.off + i * ent);
                        if (e + (long)ent > b.Length) break;
                        uint nameOff = U32(b, (int)e);
                        byte info; ushort shndx; ulong value, size;
                        if (is64) { info = b[e + 4]; shndx = (ushort)U16(b, (int)e + 6); value = U64(b, (int)e + 8); size = U64(b, (int)e + 16); }
                        else { value = U32(b, (int)e + 4); size = U32(b, (int)e + 8); info = b[e + 12]; shndx = (ushort)U16(b, (int)e + 14); }
                        string name = CStr(b, (long)str.off + nameOff, (long)(str.off + str.size));
                        if (string.IsNullOrEmpty(name)) continue;
                        int type = info & 0xf;
                        list.Add(new ElfSymbol { Name = name, IsFunction = type == 2 || type == 10, IsDefined = shndx != 0, Value = value, Size = size });
                    }
                }
                if (list.Count == 0 && error == null) error = "no .dynsym";
            }
            catch (Exception e) { error = e.GetType().Name + ": " + e.Message; }
            return list;
        }

        /// <summary>Printable ASCII runs (min length) that contain any of the needles (case-insensitive).</summary>
        public static List<string> Strings(byte[] b, int minLen, string[] needles, int max = 200)
        {
            var found = new List<string>();
            var seen = new HashSet<string>();
            int start = -1;
            for (int i = 0; i <= b.Length; i++)
            {
                bool printable = i < b.Length && b[i] >= 0x20 && b[i] < 0x7f;
                if (printable) { if (start < 0) start = i; continue; }
                if (start >= 0 && i - start >= minLen)
                {
                    int len = Math.Min(i - start, 300);
                    string s = Encoding.ASCII.GetString(b, start, len);
                    foreach (var n in needles)
                        if (s.IndexOf(n, StringComparison.OrdinalIgnoreCase) >= 0)
                        {
                            if (seen.Add(s)) found.Add(s);
                            break;
                        }
                    if (found.Count >= max) return found;
                }
                start = -1;
            }
            return found;
        }

        static string CStr(byte[] b, long off, long limit)
        {
            if (off < 0 || off >= b.Length) return null;
            long end = off;
            long lim = Math.Min(limit, b.Length);
            while (end < lim && b[end] != 0) end++;
            return Encoding.ASCII.GetString(b, (int)off, (int)(end - off));
        }

        static int U16(byte[] b, int o) => b[o] | (b[o + 1] << 8);
        static uint U32(byte[] b, int o) => (uint)(b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24));
        static ulong U64(byte[] b, int o) => U32(b, o) | ((ulong)U32(b, o + 4) << 32);

        public static byte[] ReadCapped(string path, long maxBytes)
        {
            var fi = new FileInfo(path);
            if (!fi.Exists || fi.Length > maxBytes) return null;
            return File.ReadAllBytes(path);
        }
    }
}
