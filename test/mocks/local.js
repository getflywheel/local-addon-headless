const LightningServicePlatform = {
	DarwinArm64: 'darwin-arm64',
	Darwin: 'darwin',
	Win32: 'win32',
	Win32x64: 'win64',
	Linux: 'linux',
};

const SiteServiceType = {
	LIGHTNING: 'lightning',
};

const SiteServiceRole = {
	HTTP: 'http',
	DATABASE: 'db',
	PHP: 'php',
	FRONTEND: 'frontend',
	OTHER: 'other',
};

const MultiSite = {
	No: '',
	Subdir: 'ms-subdir',
	Subdomain: 'ms-subdomain',
};

module.exports = {
	LightningServicePlatform,
	SiteServiceType,
	SiteServiceRole,
	MultiSite,
};
