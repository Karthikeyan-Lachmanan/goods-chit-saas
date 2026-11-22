import { logoUrl, sniffImage } from './tenant-logo.service';

describe('sniffImage', () => {
  it('recognises PNG, JPEG and WebP by magic bytes', () => {
    expect(sniffImage(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]))).toBe('image/png');
    expect(sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffImage(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')]))).toBe('image/webp');
  });

  it('rejects SVG, HTML and junk', () => {
    expect(sniffImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(sniffImage(Buffer.from('<html><script>alert(1)</script>'))).toBeNull();
    expect(sniffImage(Buffer.alloc(0))).toBeNull();
  });
});

describe('logoUrl', () => {
  it('is versioned by update time, and null without a logo', () => {
    expect(logoUrl('sri-lakshmi', new Date(1700000000000))).toBe('/api/v1/public/tenants/sri-lakshmi/logo?v=1700000000000');
    expect(logoUrl('sri-lakshmi', null)).toBeNull();
  });
});
