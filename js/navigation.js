/**
 * This demo's navigation on the shared header code: the titles of its controls. The
 * nav-7 glyphs and the help dialog are js/shell/navigation.js, the dataset picker js/shell/header.js
 * (citymeter-shell: edit those in every repository at once, js/shell/manifest.json).
 */
import {installNavigation, NAV_GLYPHS, NAV_ICON_CONTRACT} from './shell/navigation.js';
import {installHeader} from './shell/header.js';

export {NAV_GLYPHS, NAV_ICON_CONTRACT};

const TITLES = {
  'fit-map': 'ปรับแผนที่ให้เห็นทุกเส้นตามตัวกรอง',
  'bangkok-map': 'กลับไปดูพื้นที่กรุงเทพฯ',
  'toggle-3d': 'สลับมุมมอง 3 มิติกับแผนผัง 2 มิติ',
  'mobile-panel': 'เปิดแผงข้อมูลและตัวกรอง',
  'open-help': 'เปิดวิธีใช้',
  'toggle-insights': 'เปิดหรือย่อกราฟเปรียบเทียบ',
  'open-table': 'เปิดตารางทุกฉบับตามตัวกรอง',
  'toggle-table': 'ปิดตารางและกลับไปแผนที่',
  'search': 'ค้นหาชื่อโครงการ อำเภอ ตำบล หรือจังหวัด',
  'province': 'กรองตามจังหวัดที่ระบุในฉบับ',
  'term': 'กรองตามอายุของ พ.ร.ฎ. ที่คำนวณถึงวันนี้',
  'kind': 'กรองตามประเภทโครงการ',
  'agency': 'กรองตามหน่วยงานเจ้าหน้าที่เวนคืนที่ระบุในฉบับ',
  'method': 'กรองตามเส้นบนแผนที่และวิธีวางเส้น',
  'sort': 'เลือกลำดับของตาราง',
  'prev-page': 'ดูหน้าก่อนหน้าของตาราง',
  'next-page': 'ดูหน้าถัดไปของตาราง',
  'tab-method': 'แผนที่แต่ละแผ่นห่างจากถนนจริงกี่เมตร แยกตามวิธีวางเส้น',
  'tab-due': 'วันครบอายุของฉบับที่ยังไม่ครบอายุ',
  'tab-year': 'จำนวนฉบับที่ประกาศในแต่ละปี',
  'tab-province': 'จำนวนฉบับตามจังหวัด',
};

if (typeof document !== 'undefined') {
  installNavigation({titles: TITLES, pictogramProbe: ''});
  installHeader();
}
