<?php
require_once __DIR__ . '/layout.php';
$config = json_decode(file_get_contents(__DIR__ . '/mqtt_config.json'), true);
$sensors = ['clouds' => 'Cloud sensor', 'sqm' => 'Sky quality (SQM)'];

layout_start('Wall display | Wheathampstead AstroPhotography Conditions', 'wall');
?>
<link rel="stylesheet" href="<?= asset('wall.css') ?>">
<section id="wallView" class="wall-view" aria-labelledby="wallTitle" data-host="<?= htmlspecialchars($config['host'] ?? 'localhost') ?>">
    <div class="wall-heading">
        <h1 id="wallTitle">Sky conditions</h1>
        <?php expand_button('wallView', 'wall display'); ?>
    </div>
    <div class="wall-grid">
        <?php foreach ($sensors as $id => $label):
            $sensor = $config['topics'][$id] ?? [];
            $topic = $sensor['topic'] ?? 'Observatory/' . $id;
        ?>
            <section class="panel wall-sensor" data-sensor="<?= $id ?>" data-topic="<?= htmlspecialchars($topic) ?>" data-state="waiting" aria-labelledby="<?= $id ?>Label">
                <h2 id="<?= $id ?>Label"><?= icon($id, 32) ?><?= $label ?></h2>
                <p class="wall-reading">
                    <span id="<?= $id ?>Value">—</span>
                    <span class="wall-unit"><?= htmlspecialchars($sensor['unit'] ?? '') ?></span>
                </p>
                <p class="wall-age">Awaiting reading</p>
            </section>
        <?php endforeach; ?>
    </div>
</section>
<script defer src="<?= asset('wall.js') ?>"></script>
<?php layout_end(); ?>
