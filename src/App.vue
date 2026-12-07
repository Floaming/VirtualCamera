<template>
    <div class="shell">
        <nav class="nav">
            <span class="brand">VirtualCamera</span>
            <RouterLink to="/" class="tab">图片工作台</RouterLink>
            <RouterLink to="/camera" class="tab">相机参数</RouterLink>
            <RouterLink to="/frequency" class="tab">频域处理</RouterLink>
        </nav>
        <main class="page">
            <RouterView />
        </main>
    </div>
</template>