import * as migration_20260720_185735_initial from './20260720_185735_initial';
import * as migration_20260721_084024_add_events from './20260721_084024_add_events';
import * as migration_20260724_100420_add_raw_uploads from './20260724_100420_add_raw_uploads';
import * as migration_20260728_055135_add_raw_upload_detail from './20260728_055135_add_raw_upload_detail';
import * as migration_20260729_070548_inline_colourways from './20260729_070548_inline_colourways';
import * as migration_20260729_120855_add_raw_upload_retry from './20260729_120855_add_raw_upload_retry';
import * as migration_20260803_090000_add_file_colour_details from './20260803_090000_add_file_colour_details';
import * as migration_20260803_140000_add_artwork_verdict from './20260803_140000_add_artwork_verdict';
import * as migration_20260811_163415_catalogue_defaults from './20260811_163415_catalogue_defaults';
import * as migration_20260811_190000_folders_on_media from './20260811_190000_folders_on_media';
import * as migration_20260817_120000_build_process_and_description from './20260817_120000_build_process_and_description';
import * as migration_20260905_090000_site_logo from './20260905_090000_site_logo';
import * as migration_20260905_150000_footer_facts from './20260905_150000_footer_facts';
import * as migration_20260907_120000_add_inquiries from './20260907_120000_add_inquiries'
import * as migration_20260915_220451_add_document_visits from './20260915_220451_add_document_visits'
import * as migration_20260917_120000_add_web_vitals_values from './20260917_120000_add_web_vitals_values'
import * as migration_20260923_170000_add_reset_password_requested_at from './20260923_170000_add_reset_password_requested_at'
import * as migration_20260926_200000_add_product_versions from './20260926_200000_add_product_versions';
import * as migration_20260927_120000_colourway_render_image from './20260927_120000_colourway_render_image';
import * as migration_20260929_120000_inquiry_details_and_files from './20260929_120000_inquiry_details_and_files';
import * as migration_20260930_160000_product_garment_type from './20260930_160000_product_garment_type';
import * as migration_20261002_120000_add_web_vitals_inp from './20261002_120000_add_web_vitals_inp'
import * as migration_20261004_150000_colourway_render_screen from './20261004_150000_colourway_render_screen'
import * as migration_20261005_120000_footer_tab_one_name from './20261005_120000_footer_tab_one_name'
import * as migration_20261008_150000_product_model_coming_soon from './20261008_150000_product_model_coming_soon'
import * as migration_20261007_140000_job_applications from './20261007_140000_job_applications'
import * as migration_20261007_160000_journal_case_studies from './20261007_160000_journal_case_studies'
import * as migration_20261011_120000_site_email_inquiry from './20261011_120000_site_email_inquiry'
import * as migration_20261016_150000_family_lists from './20261016_150000_family_lists'
import * as migration_20261106_190000_template_downloads from './20261106_190000_template_downloads'
import * as migration_20261107_120000_template_download_updates_stopped from './20261107_120000_template_download_updates_stopped'
import * as migration_20261211_090000_template_requests from './20261211_090000_template_requests'
import * as migration_20261212_120000_add_model_load_metrics from './20261212_120000_add_model_load_metrics'
import * as migration_20261218_120000_inquiry_attribution from './20261218_120000_inquiry_attribution'
import * as migration_20261218_120000_case_study_specs from './20261218_120000_case_study_specs'
import * as migration_20261220_120000_status_composite_indexes from './20261220_120000_status_composite_indexes'

export const migrations = [
  {
    up: migration_20260720_185735_initial.up,
    down: migration_20260720_185735_initial.down,
    name: '20260720_185735_initial',
  },
  {
    up: migration_20260721_084024_add_events.up,
    down: migration_20260721_084024_add_events.down,
    name: '20260721_084024_add_events',
  },
  {
    up: migration_20260724_100420_add_raw_uploads.up,
    down: migration_20260724_100420_add_raw_uploads.down,
    name: '20260724_100420_add_raw_uploads',
  },
  {
    up: migration_20260728_055135_add_raw_upload_detail.up,
    down: migration_20260728_055135_add_raw_upload_detail.down,
    name: '20260728_055135_add_raw_upload_detail',
  },
  {
    up: migration_20260729_070548_inline_colourways.up,
    down: migration_20260729_070548_inline_colourways.down,
    name: '20260729_070548_inline_colourways',
  },
  {
    up: migration_20260729_120855_add_raw_upload_retry.up,
    down: migration_20260729_120855_add_raw_upload_retry.down,
    name: '20260729_120855_add_raw_upload_retry'
  },
  {
    up: migration_20260803_090000_add_file_colour_details.up,
    down: migration_20260803_090000_add_file_colour_details.down,
    name: '20260803_090000_add_file_colour_details',
  },
  {
    up: migration_20260803_140000_add_artwork_verdict.up,
    down: migration_20260803_140000_add_artwork_verdict.down,
    name: '20260803_140000_add_artwork_verdict',
  },
  {
    up: migration_20260811_163415_catalogue_defaults.up,
    down: migration_20260811_163415_catalogue_defaults.down,
    name: '20260811_163415_catalogue_defaults',
  },
  {
    up: migration_20260811_190000_folders_on_media.up,
    down: migration_20260811_190000_folders_on_media.down,
    name: '20260811_190000_folders_on_media',
  },
  {
    up: migration_20260817_120000_build_process_and_description.up,
    down: migration_20260817_120000_build_process_and_description.down,
    name: '20260817_120000_build_process_and_description',
  },
  {
    up: migration_20260905_090000_site_logo.up,
    down: migration_20260905_090000_site_logo.down,
    name: '20260905_090000_site_logo',
  },
  {
    up: migration_20260905_150000_footer_facts.up,
    down: migration_20260905_150000_footer_facts.down,
    name: '20260905_150000_footer_facts',
  },
  {
    up: migration_20260907_120000_add_inquiries.up,
    down: migration_20260907_120000_add_inquiries.down,
    name: '20260907_120000_add_inquiries',
  },
  {
    up: migration_20260915_220451_add_document_visits.up,
    down: migration_20260915_220451_add_document_visits.down,
    name: '20260915_220451_add_document_visits',
  },
  {
    up: migration_20260917_120000_add_web_vitals_values.up,
    down: migration_20260917_120000_add_web_vitals_values.down,
    name: '20260917_120000_add_web_vitals_values',
  },
  {
    up: migration_20260923_170000_add_reset_password_requested_at.up,
    down: migration_20260923_170000_add_reset_password_requested_at.down,
    name: '20260923_170000_add_reset_password_requested_at',
  },
  {
    up: migration_20260926_200000_add_product_versions.up,
    down: migration_20260926_200000_add_product_versions.down,
    name: '20260926_200000_add_product_versions',
  },
  {
    up: migration_20260927_120000_colourway_render_image.up,
    down: migration_20260927_120000_colourway_render_image.down,
    name: '20260927_120000_colourway_render_image',
  },
  {
    up: migration_20260929_120000_inquiry_details_and_files.up,
    down: migration_20260929_120000_inquiry_details_and_files.down,
    name: '20260929_120000_inquiry_details_and_files',
  },
  {
    up: migration_20260930_160000_product_garment_type.up,
    down: migration_20260930_160000_product_garment_type.down,
    name: '20260930_160000_product_garment_type',
  },
  {
    up: migration_20261002_120000_add_web_vitals_inp.up,
    down: migration_20261002_120000_add_web_vitals_inp.down,
    name: '20261002_120000_add_web_vitals_inp',
  },
  {
    up: migration_20261004_150000_colourway_render_screen.up,
    down: migration_20261004_150000_colourway_render_screen.down,
    name: '20261004_150000_colourway_render_screen',
  },
  {
    up: migration_20261005_120000_footer_tab_one_name.up,
    down: migration_20261005_120000_footer_tab_one_name.down,
    name: '20261005_120000_footer_tab_one_name',
  },
  {
    up: migration_20261008_150000_product_model_coming_soon.up,
    down: migration_20261008_150000_product_model_coming_soon.down,
    name: '20261008_150000_product_model_coming_soon',
  },
  {
    up: migration_20261007_140000_job_applications.up,
    down: migration_20261007_140000_job_applications.down,
    name: '20261007_140000_job_applications',
  },
  {
    up: migration_20261007_160000_journal_case_studies.up,
    down: migration_20261007_160000_journal_case_studies.down,
    name: '20261007_160000_journal_case_studies',
  },
  {
    up: migration_20261011_120000_site_email_inquiry.up,
    down: migration_20261011_120000_site_email_inquiry.down,
    name: '20261011_120000_site_email_inquiry',
  },
  {
    up: migration_20261016_150000_family_lists.up,
    down: migration_20261016_150000_family_lists.down,
    name: '20261016_150000_family_lists',
  },
  {
    up: migration_20261106_190000_template_downloads.up,
    down: migration_20261106_190000_template_downloads.down,
    name: '20261106_190000_template_downloads',
  },
  {
    up: migration_20261107_120000_template_download_updates_stopped.up,
    down: migration_20261107_120000_template_download_updates_stopped.down,
    name: '20261107_120000_template_download_updates_stopped',
  },
  {
    up: migration_20261211_090000_template_requests.up,
    down: migration_20261211_090000_template_requests.down,
    name: '20261211_090000_template_requests',
  },
  {
    up: migration_20261212_120000_add_model_load_metrics.up,
    down: migration_20261212_120000_add_model_load_metrics.down,
    name: '20261212_120000_add_model_load_metrics',
  },
  {
    up: migration_20261218_120000_inquiry_attribution.up,
    down: migration_20261218_120000_inquiry_attribution.down,
    name: '20261218_120000_inquiry_attribution',
  },
  {
    up: migration_20261218_120000_case_study_specs.up,
    down: migration_20261218_120000_case_study_specs.down,
    name: '20261218_120000_case_study_specs',
  },
  {
    up: migration_20261220_120000_status_composite_indexes.up,
    down: migration_20261220_120000_status_composite_indexes.down,
    name: '20261220_120000_status_composite_indexes',
  },
];
