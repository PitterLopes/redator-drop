<?php
/**
 * Plugin Name: Redator Drop – campos de SEO na API
 * Description: Deixa o Redator Drop ler e gravar o título, a meta descrição, a palavra-chave e a imagem de compartilhamento do Yoast SEO pela API do WordPress, e criar redirecionamentos 301 no plugin Redirection com um usuário Editor (sem precisar de administrador).
 * Version: 1.0
 *
 * Como instalar: envie este arquivo para wp-content/mu-plugins/ (crie a pasta se não existir).
 * Plugins nessa pasta ligam sozinhos e não aparecem para desativar por engano.
 */

add_action('init', function () {
    $campos = array(
        '_yoast_wpseo_title',
        '_yoast_wpseo_metadesc',
        '_yoast_wpseo_focuskw',
        '_yoast_wpseo_opengraph-image',
        '_yoast_wpseo_opengraph-image-id',
        '_yoast_wpseo_twitter-image',
        '_yoast_wpseo_twitter-image-id',
    );
    foreach ($campos as $campo) {
        register_post_meta('post', $campo, array(
            'type'          => 'string',
            'single'        => true,
            'show_in_rest'  => true,
            'auth_callback' => function () {
                return current_user_can('edit_posts');
            },
        ));
    }
});

// O plugin Redirection só deixa administradores mexerem nos redirecionamentos.
// Isto libera também para Editores (quem pode editar posts de outras pessoas), que é o papel do robô.
add_filter('redirection_role', function () {
    return 'edit_others_posts';
});
