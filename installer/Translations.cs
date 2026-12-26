static partial class Setup {
    static string Localize(string en,string ru,string es,string zh) {
        string culture=System.Globalization.CultureInfo.CurrentUICulture.Name.ToLowerInvariant();
        if(culture.StartsWith("ru"))return ru;
        if(culture.StartsWith("es"))return es;
        if(culture=="zh"||culture.StartsWith("zh-cn")||culture.StartsWith("zh-hans")||culture.StartsWith("zh-sg"))return zh;
        return en;
    }
    static string T(string text) {
        switch (text) {
            case "Redirected directory is not supported. ": return Localize("Redirected directory is not supported. ", "Нельзя использовать каталог-ссылку: ", "No se admite un directorio redirigido. ", "不能使用重定向目录。");
            case "Remove ": return Localize("Remove ", "Удалить ", "¿Desinstalar ", "是否为当前用户卸载 ");
            case " for this user? Close the app first.": return Localize(" for this user? Close the app first.", " для текущего пользователя? Закройте приложение перед удалением.", " para este usuario? Cierra la aplicación antes de continuar.", "？请先关闭应用。");
            case "The app was removed. Settings were kept. You can delete Uninstall.exe after closing this window.": return Localize("The app was removed. Settings were kept. You can delete Uninstall.exe after closing this window.", "Программа удалена. Настройки сохранены. Оставшийся файл Uninstall.exe можно удалить после закрытия этого окна.", "Se ha desinstalado la aplicación. Se han conservado los ajustes. Puedes eliminar Uninstall.exe al cerrar esta ventana.", "应用已卸载，设置已保留。关闭窗口后可以删除 Uninstall.exe。");
            case "Missing file in package · ": return Localize("Missing file in package · ", "В пакете отсутствует ", "Falta un archivo en el paquete · ", "软件包中缺少文件 · ");
            case "Installation package is incomplete.": return Localize("Installation package is incomplete.", "Установочный архив неполный.", "El paquete de instalación está incompleto.", "安装包不完整。");
            case "This version already exists. Uninstall 3.5.0 in Windows Settings and check the folder ": return Localize("This version already exists. Uninstall 3.5.0 in Windows Settings and check the folder ", "Папка или ярлык этой версии уже существуют. Удалите прежнюю версию 3.5.0 через параметры Windows и проверьте папку ", "Esta versión ya existe. Desinstala 3.5.0 en la configuración de Windows y comprueba la carpeta ", "此版本已存在。请在 Windows 设置中卸载 3.5.0 并检查文件夹 ");
            case "Check the remaining file ": return Localize("Check the remaining file ", "Проверьте оставшийся файл ", "Comprueba el archivo restante ", "请检查残留文件 ");
            case "Install ": return Localize("Install ", "Установка ", "Instalar ", "安装 ");
            case "A shortcut will be added to Start. Earlier versions stay in their own folders. Internet access is not required.\r\n\r\n": return Localize("A shortcut will be added to Start. Earlier versions stay in their own folders. Internet access is not required.\r\n\r\n", "Ярлык появится в меню «Пуск». Прежние версии останутся в своих папках. Для установки не нужен интернет.\r\n\r\n", "Se añadirá un acceso directo a Inicio. Se conservarán las versiones anteriores. No se necesita conexión a internet.\r\n\r\n", "将在开始菜单中添加快捷方式。旧版本保留在原文件夹中。无需联网。\r\n\r\n");
            case "Install": return Localize("Install", "Установить", "Instalar", "安装");
            case "Cancel": return Localize("Cancel", "Отмена", "Cancelar", "取消");
            case "Installing…": return Localize("Installing…", "Установка…", "Instalando…", "正在安装…");
            case "Ready. Find the app in the Start menu.\r\n\r\n": return Localize("Ready. Find the app in the Start menu.\r\n\r\n", "Готово. Программа доступна в меню «Пуск».\r\n\r\n", "Listo. Encontrarás la aplicación en Inicio.\r\n\r\n", "安装完成。请在开始菜单中找到应用。\r\n\r\n");
            case "Launch": return Localize("Launch", "Запустить", "Abrir", "启动");
            case "Close": return Localize("Close", "Закрыть", "Cerrar", "关闭");
            default: return text;
        }
    }
}
