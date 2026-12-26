// Turns a raw H.264 Annex-B stream (res/media/black.h264: x264 with access unit delimiters and SPS/PPS
// before every keyframe) into what ESPlayer takes, like OmegaTube feeds it from MP4: an avcC record as codec
// data and one length-prefixed (AVCC) sample per frame.
using System;
using System.Collections.Generic;
using System.IO;

namespace SleepLab
{
    public class H264Frame
    {
        public byte[] Data;   // AVCC: 4-byte big-endian length + NAL, repeated
        public bool Key;
    }

    public class H264Stream
    {
        public byte[] AvcC;
        public int Width, Height;
        public List<H264Frame> Frames = new List<H264Frame>();
    }

    public static class AnnexB
    {
        public static List<byte[]> Nals(byte[] b)
        {
            var nals = new List<byte[]>();
            int i = 0, start = -1;
            while (i + 3 <= b.Length)
            {
                bool sc3 = b[i] == 0 && b[i + 1] == 0 && b[i + 2] == 1;
                if (sc3)
                {
                    if (start >= 0) nals.Add(Slice(b, start, TrimZeros(b, start, i)));
                    i += 3;
                    start = i;
                    continue;
                }
                i++;
            }
            if (start >= 0 && start < b.Length) nals.Add(Slice(b, start, b.Length));
            nals.RemoveAll(n => n.Length == 0);
            return nals;
        }

        static int TrimZeros(byte[] b, int start, int end)
        {
            while (end > start && b[end - 1] == 0) end--;   // the 4-byte start code's leading zero
            return end;
        }

        static byte[] Slice(byte[] b, int from, int to)
        {
            var r = new byte[Math.Max(0, to - from)];
            Array.Copy(b, from, r, 0, r.Length);
            return r;
        }

        public static H264Stream Parse(byte[] annexB)
        {
            var st = new H264Stream();
            byte[] sps = null, pps = null;
            var cur = new List<byte[]>();
            bool curKey = false;
            void Flush()
            {
                if (cur.Count == 0) return;
                var ms = new MemoryStream();
                foreach (var n in cur)
                {
                    ms.WriteByte((byte)(n.Length >> 24)); ms.WriteByte((byte)(n.Length >> 16));
                    ms.WriteByte((byte)(n.Length >> 8)); ms.WriteByte((byte)n.Length);
                    ms.Write(n, 0, n.Length);
                }
                st.Frames.Add(new H264Frame { Data = ms.ToArray(), Key = curKey });
                cur.Clear();
                curKey = false;
            }
            foreach (var n in Nals(annexB))
            {
                int type = n[0] & 0x1f;
                switch (type)
                {
                    case 9: Flush(); break;                       // access unit delimiter: a new frame
                    case 7: if (sps == null) sps = n; break;      // SPS / PPS go to avcC
                    case 8: if (pps == null) pps = n; break;
                    default:
                        if (type == 5) curKey = true;
                        cur.Add(n);
                        break;
                }
            }
            Flush();
            if (sps == null || pps == null || sps.Length < 4) throw new InvalidDataException("no SPS/PPS in the stream");
            var a = new MemoryStream();
            a.WriteByte(1); a.WriteByte(sps[1]); a.WriteByte(sps[2]); a.WriteByte(sps[3]);
            a.WriteByte(0xFF);                 // 4-byte NAL lengths
            a.WriteByte(0xE1);                 // one SPS
            a.WriteByte((byte)(sps.Length >> 8)); a.WriteByte((byte)sps.Length); a.Write(sps, 0, sps.Length);
            a.WriteByte(1);                    // one PPS
            a.WriteByte((byte)(pps.Length >> 8)); a.WriteByte((byte)pps.Length); a.Write(pps, 0, pps.Length);
            st.AvcC = a.ToArray();
            return st;
        }
    }
}
