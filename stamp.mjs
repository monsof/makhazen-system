import * as ResEdit from 'resedit';
import fs from 'fs';
const [,, input, output, ico] = process.argv;
const exe = ResEdit.NtExecutable.from(fs.readFileSync(input), { ignoreCert: true });
const res = ResEdit.NtExecutableResource.from(exe);
const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(ico));
ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, 1, 1033, iconFile.icons.map(i => i.data));
const vi = ResEdit.Resource.VersionInfo.createEmpty();
vi.setFileVersion(1, 2, 0, 0, 1033);
vi.setProductVersion(1, 2, 0, 0, 1033);
vi.setStringValues({ lang: 1033, codepage: 1200 }, {
  CompanyName: 'م. منصف أبوبكر',
  FileDescription: 'منظومة مخازن - إدارة المخازن',
  ProductName: 'Makhazen - منظومة مخازن',
  LegalCopyright: 'إعداد م. منصف أبوبكر',
  OriginalFilename: 'Makhazen.exe',
  InternalName: 'Makhazen',
  FileVersion: '1.2.0',
  ProductVersion: '1.2.0',
  Comments: 'منظومة احترافية لإدارة المخازن - تعمل محلياً',
});
vi.outputToResourceEntries(res.entries);
res.outputResource(exe);
fs.writeFileSync(output, Buffer.from(exe.generate()));
console.log('stamped', output, fs.statSync(output).size);
