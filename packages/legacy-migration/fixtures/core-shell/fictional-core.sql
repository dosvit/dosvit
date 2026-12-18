INSERT INTO `regions` (`id`, `name`, `created_at`, `updated_at`) VALUES
(1, 'Неіснуюча область', '2024-01-01 00:00:00', '2024-01-02 00:00:00');

INSERT INTO `settlement_types` (`id`, `name`, `created_at`, `updated_at`) VALUES
(1, 'Вигадане місто', '2024-01-01 00:00:00', '2024-01-02 00:00:00');

INSERT INTO `territorial_districts` (`id`, `name`, `region_id`, `created_at`, `updated_at`) VALUES
(10, 'Прикладний район', 1, '2024-01-01 00:00:00', '2024-01-02 00:00:00');

INSERT INTO `municipalities` (`id`, `name`, `alias`, `domains`, `locales`, `address`, `phone`, `email`, `about`, `analytics`, `logo`, `link_fb`, `link_twitter`, `administrative_center_id`, `region_id`, `edrpou`, `koatuu`, `area`, `created_at`, `updated_at`, `deleted_at`, `statistics`, `share_image`, `meta_title`, `meta_description`, `map`, `contacts_title`, `hotline_description`, `contacts_active`, `link_youtube`, `link_instagram`, `terms`) VALUES
(100, 'Вигадана громада', 'fictional-hromada', '["fictional-hromada.example.test"]', NULL, '{"skipped":"address-never-return"}', '["phone-never-return"]', '["email-never-return"]', NULL, 'analytics-never-return', 'branding/logo.svg', NULL, NULL, 1000, 1, NULL, NULL, NULL, '2024-02-01 00:00:00', '2024-02-02 00:00:00', NULL, NULL, 'branding/share.png', 'Вигадана громада', 'Лише тестові дані', NULL, NULL, NULL, 1, NULL, NULL, NULL),
(200, 'Видалена вигадана громада', 'deleted-fictional-hromada', NULL, NULL, '{}', '[]', '[]', NULL, NULL, NULL, NULL, NULL, NULL, 1, NULL, NULL, NULL, '2024-02-01 00:00:00', '2024-02-02 00:00:00', '2025-01-01 00:00:00', NULL, NULL, NULL, NULL, NULL, NULL, NULL, 0, NULL, NULL, NULL);

INSERT INTO `settings` (`id`, `name`, `key`, `value`, `municipality_id`, `created_at`, `updated_at`) VALUES
(1, 'layout', 'theme', '{"theme":"blueTheme"}', 100, '2024-03-01 00:00:00', '2024-03-02 00:00:00'),
(2, 'layout', 'navigation', '{"menuDisabled":false,"defaultMainPage":"news"}', 100, '2024-03-01 00:00:00', '2024-03-02 00:00:00'),
(3, 'menu', 'general', '[{"module":"news","sort":2},{"module":"static-pages","sort":4}]', 100, '2024-03-01 00:00:00', '2024-03-02 00:00:00'),
(4, 'menu', 'extended', '[{"module":"static-pages","sort":1}]', 100, '2024-03-01 00:00:00', '2024-03-02 00:00:00');

INSERT INTO `modules` (`id`, `manifest-spec`, `version`, `name`, `icons`, `i18n`, `require`, `app`, `clients`, `meta`, `schema`, `created_at`, `updated_at`, `key`, `permissions`) VALUES
(10, 1, '1.0.0', 'news', NULL, NULL, NULL, NULL, NULL, NULL, NULL, '2024-01-01 00:00:00', '2024-01-02 00:00:00', 'fixture-signing-secret-never-return', NULL),
(11, 1, '2.0.0', 'news', NULL, NULL, NULL, NULL, NULL, NULL, NULL, '2024-01-01 00:00:00', '2024-01-02 00:00:00', 'fixture-old-secret-never-return', NULL),
(12, 1, '1.0.0', 'static-pages', NULL, NULL, NULL, NULL, NULL, NULL, NULL, '2024-01-01 00:00:00', '2024-01-02 00:00:00', 'fixture-static-secret-never-return', NULL);

INSERT INTO `module_municipality` (`id`, `module_id`, `municipality_id`, `key`, `status`, `created_at`, `updated_at`, `favourite`, `deleted_at`, `slug`, `migrate_from`) VALUES
(10000, 10, 100, 'fixture-install-secret-never-return', 'active', '2024-04-01 00:00:00', '2024-04-02 00:00:00', 1, NULL, 'news', NULL),
(10001, 11, 100, 'fixture-fallback-secret-never-return', 'fallback', '2024-03-01 00:00:00', '2024-03-02 00:00:00', 1, NULL, 'news', NULL),
(10002, 12, 100, 'fixture-static-install-secret-never-return', 'inactive', '2024-04-01 00:00:00', '2024-04-02 00:00:00', 0, NULL, 'useful-info', NULL),
(20000, 10, 200, 'fixture-deleted-client-secret-never-return', 'active', '2024-04-01 00:00:00', '2024-04-02 00:00:00', 1, NULL, 'news', NULL);

INSERT INTO `territorial_units` (`id`, `name`, `slug`, `district_id`, `type_id`, `municipality_id`, `address`, `email`, `phone`, `area`, `population`, `created_at`, `updated_at`, `head`) VALUES
(1000, 'Вигаданий центр', 'fictional-center', 10, 1, 100, '{"skipped":"unit-address-never-return"}', '["unit-email-never-return"]', '["unit-phone-never-return"]', 12.5, 1234, '2024-05-01 00:00:00', '2024-05-02 00:00:00', 'person-name-never-return'),
(2000, 'Видалений центр', 'deleted-center', 10, 1, 200, '{}', '[]', '[]', NULL, NULL, '2024-05-01 00:00:00', '2024-05-02 00:00:00', NULL);
