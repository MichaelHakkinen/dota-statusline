@echo off
rem Builds bin\updator.exe with the C# compiler that ships with Windows.
setlocal
set CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe
if not exist "%CSC%" set CSC=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe
if not exist "%CSC%" (echo csc.exe not found & exit /b 1)
if not exist "%~dp0..\bin" mkdir "%~dp0..\bin"
"%CSC%" /nologo /target:exe /optimize+ /r:System.Web.Extensions.dll /out:"%~dp0..\bin\updator.exe" "%~dp0updator.cs"
exit /b %ERRORLEVEL%
