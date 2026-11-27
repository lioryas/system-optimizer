// Full machine specification. Collected once (and on Refresh), since it
// changes rarely. Every source is optional: a failure leaves that section empty.
const si = require('systeminformation');
const { runJson } = require('./ps');

const settle = async (p) => { try { return await p; } catch { return null; } };

const WIN_EXTRA = `
$cs  = Get-CimInstance Win32_ComputerSystem
$os  = Get-CimInstance Win32_OperatingSystem
$tpm = $null; try { $tpm = Get-CimInstance -Namespace root/cimv2/Security/MicrosoftTpm -ClassName Win32_Tpm -ErrorAction Stop | Select-Object -First 1 } catch {}
$vbs = $null; try { $vbs = Get-CimInstance -Namespace root/Microsoft/Windows/DeviceGuard -ClassName Win32_DeviceGuard -ErrorAction Stop } catch {}
$cv  = Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion'
$pf  = @(Get-CimInstance Win32_PageFileUsage | ForEach-Object { [pscustomobject]@{ path=$_.Name; allocatedMB=$_.AllocatedBaseSize; usedMB=$_.CurrentUsage; peakMB=$_.PeakUsage } })
$mon = @(); try { $mon = @(Get-CimInstance -Namespace root/wmi -ClassName WmiMonitorID -ErrorAction Stop | ForEach-Object {
  $dec = { param($a) if ($a) { (-join ($a | Where-Object { $_ -ne 0 } | ForEach-Object { [char]$_ })).Trim() } else { '' } }
  [pscustomobject]@{ manufacturer = (& $dec $_.ManufacturerName); model = (& $dec $_.UserFriendlyName); serial = (& $dec $_.SerialNumberID); year = $_.YearOfManufacture } }) } catch {}
$bt = $null; try { $bt = (Get-CimInstance -Namespace root/wmi -ClassName BatteryStaticData -ErrorAction Stop | Select-Object -First 1) } catch {}
[pscustomobject]@{
  computerName = $env:COMPUTERNAME
  domain = $cs.Domain; partOfDomain = $cs.PartOfDomain; userName = $cs.UserName
  systemType = $cs.SystemType; hypervisorPresent = $cs.HypervisorPresent
  osCaption = $os.Caption; osBuild = $os.BuildNumber; displayVersion = $cv.DisplayVersion; ubr = $cv.UBR
  installDate = $os.InstallDate; lastBoot = $os.LastBootUpTime
  totalVirtualMB = [math]::Round($os.TotalVirtualMemorySize/1024); freeVirtualMB = [math]::Round($os.FreeVirtualMemory/1024)
  pageFiles = $pf
  tpm = if ($tpm) { [pscustomobject]@{ present=$true; enabled=$tpm.IsEnabled_InitialValue; version=$tpm.SpecVersion; manufacturer=$tpm.ManufacturerIdTxt } } else { $null }
  vbsStatus = if ($vbs) { $vbs.VirtualizationBasedSecurityStatus } else { $null }
  monitors = $mon
}`;

async function collectSpecs() {
  const [system, bios, baseboard, chassis, cpu, cpuFlags, cache, mem, memLayout, graphics,
    diskLayout, fsSize, osInfo, net, battery, audio, usb, bluetooth, printer, winExtra] = await Promise.all([
    settle(si.system()), settle(si.bios()), settle(si.baseboard()), settle(si.chassis()),
    settle(si.cpu()), settle(si.cpuFlags()), settle(si.cpuCache()), settle(si.mem()), settle(si.memLayout()),
    settle(si.graphics()), settle(si.diskLayout()), settle(si.fsSize()), settle(si.osInfo()),
    settle(si.networkInterfaces()), settle(si.battery()), settle(si.audio()), settle(si.usb()),
    settle(si.bluetoothDevices()), settle(si.printer()), settle(runJson(WIN_EXTRA, null, 60000)),
  ]);
  return {
    collectedAt: Date.now(),
    system, bios, baseboard, chassis, cpu, cpuFlags, cache, mem, memLayout, graphics,
    diskLayout, fsSize, osInfo,
    network: Array.isArray(net) ? net : net ? [net] : [],
    battery, audio, usb, bluetooth, printer, windows: winExtra,
  };
}

module.exports = { collectSpecs };
